const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const config = require('../config').default;
const { listTasks, listDirectoryContents } = require('../utils/s3');

// Function to generate a unique hash for a comparison
const generateComparisonHash = (taskId, optionA, optionB) => {
  const data = `${taskId}:${optionA}:${optionB}:${Date.now()}`;
  return crypto.createHash('sha256').update(data).digest('hex').substring(0, 12);
};

// Function to check if directory is human artifact (case-insensitive)
const isHuman = (str) => {
  const lowerName = str.toLowerCase();
  return lowerName.includes('human');
};

// Function to get display name (strips ai_deliverable/ prefix if present)
const getDisplayName = (path) => {
  if (path.startsWith('ai_deliverable/')) {
    return path.replace('ai_deliverable/', '');
  }
  return path;
};

// Function to save comparison to file
const saveComparison = (comparison) => {
  if (!comparison.taskId || comparison.taskId.trim() === '') {
    if (comparison.leftOptionPath && comparison.leftOptionPath.includes('/')) {
      const parts = comparison.leftOptionPath.split('/');
      if (parts.length > 0) {
        comparison.taskId = parts[0];
      }
    } else {
      throw new Error("Cannot save comparison with empty taskId");
    }
  }
  
  if (comparison.taskId === 'Unnamed Task' || comparison.taskId === 'Unnamed') {
    throw new Error("Invalid taskId: 'Unnamed Task' is not allowed");
  }
  
  const filePath = path.join(config.comparisonsDir, `${comparison.hash}.json`);
  fs.writeFileSync(filePath, JSON.stringify(comparison, null, 2));
  return comparison;
};

// Get subdirectories from S3 for a task (expanding ai_deliverable if it exists)
async function getTaskSubdirectories(taskId) {
  const taskPrefix = `${config.s3.tasksPrefix}${taskId}/`;
  const contents = await listDirectoryContents(taskPrefix);
  
  // Filter out project folder and get only directories
  const subdirs = contents
    .filter(item => item.type === 'folder' && item.name !== 'project')
    .map(item => item.name);
  
  const models = [];
  
  for (const subdir of subdirs) {
    if (subdir === 'ai_deliverable') {
      // Expand ai_deliverable to include each AI model inside it
      const aiDeliverablePath = `${taskPrefix}ai_deliverable/`;
      try {
        const aiModels = await listDirectoryContents(aiDeliverablePath);
        const aiModelNames = aiModels
          .filter(item => item.type === 'folder')
          .map(item => `ai_deliverable/${item.name}`);
        models.push(...aiModelNames);
      } catch (err) {
        console.error(`Error reading ai_deliverable for ${taskId}:`, err);
      }
    } else {
      models.push(subdir);
    }
  }
  
  return models;
}

// Generate comparisons for a specific task (S3 version)
router.post('/generate-task/:taskId', async (req, res) => {
  try {
    const { taskId } = req.params;
    const { saveToFile = false, overwriteExisting = false } = req.body;
    
    if (!taskId) {
      return res.status(400).json({ error: 'Task ID is required' });
    }
    
    // Load existing comparisons
    const existingComparisons = new Map();
    if (!overwriteExisting && fs.existsSync(config.comparisonsDir)) {
      const existingFiles = fs.readdirSync(config.comparisonsDir)
        .filter(file => file.endsWith('.json') && file !== 'summary.json');
      
      for (const file of existingFiles) {
        try {
          const filePath = path.join(config.comparisonsDir, file);
          const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          
          if (content.taskId === taskId && content.leftOptionPath && content.rightOptionPath) {
            const key = `${content.taskId}:${content.leftOptionPath}:${content.rightOptionPath}`;
            const reverseKey = `${content.taskId}:${content.rightOptionPath}:${content.leftOptionPath}`;
            existingComparisons.set(key, content);
            existingComparisons.set(reverseKey, content);
          }
        } catch (err) {
          console.error(`Error reading existing comparison file ${file}:`, err);
        }
      }
    }
    
    // Get subdirectories from S3
    const subdirs = await getTaskSubdirectories(taskId);
    
    if (subdirs.length === 0) {
      return res.status(404).json({ error: `No subdirectories found for task: ${taskId}` });
    }
    
    // Generate all possible pairs
    const createdComparisons = [];
    const skippedComparisons = [];
    let warning = null;
    
    // Handle single input case (likely only human artifacts, no ai_artifact)
    if (subdirs.length === 1) {
      const isHumanOnly = isHuman(subdirs[0]);
      const artifactType = isHumanOnly ? 'human artifacts only' : `only ${subdirs[0]}`;
      warning = `Task ${taskId} has ${artifactType}. Creating self-comparison for display purposes.`;
      console.warn(warning);
      
      const option = subdirs[0];
      const comparisonKey = `${taskId}:${option}:${option}`;
      const existingComparison = existingComparisons.get(comparisonKey);
      
      if (!overwriteExisting && existingComparison) {
        skippedComparisons.push({
          hash: existingComparison.hash,
          taskId,
          leftOption: option,
          rightOption: option,
          url: `/compare/${existingComparison.hash}`,
          existing: true,
          isSelfComparison: true
        });
      } else {
        const hash = generateComparisonHash(taskId, option, option);
        const isAI = !isHuman(option);
        
        const comparison = {
          hash,
          taskId,
          leftOptionPath: option,
          rightOptionPath: option,
          leftModelName: getDisplayName(option),
          rightModelName: getDisplayName(option),
          isLeftAI: isAI,
          isRightAI: isAI,
          isSelfComparison: true,
          createdAt: new Date().toISOString()
        };
        
        try {
          saveComparison(comparison);
          
          const comparisonData = {
            hash,
            taskId,
            leftOption: option,
            rightOption: option,
            url: `/compare/${hash}`,
            isSelfComparison: true
          };
          
          createdComparisons.push(comparisonData);
        } catch (err) {
          console.error(`Error creating self-comparison for ${taskId}:`, err.message);
        }
      }
    }
    
    for (let i = 0; i < subdirs.length; i++) {
      for (let j = i + 1; j < subdirs.length; j++) {
        const leftOption = subdirs[i];
        const rightOption = subdirs[j];
        
        const comparisonKey = `${taskId}:${leftOption}:${rightOption}`;
        const existingComparison = existingComparisons.get(comparisonKey);
        
        if (!overwriteExisting && existingComparison) {
          skippedComparisons.push({
            hash: existingComparison.hash,
            taskId,
            leftOption,
            rightOption,
            url: `/compare/${existingComparison.hash}`,
            existing: true
          });
          continue;
        }
        
        const hash = generateComparisonHash(taskId, leftOption, rightOption);
        const isLeftAI = !isHuman(leftOption);
        const isRightAI = !isHuman(rightOption);
        
        const comparison = {
          hash,
          taskId,
          leftOptionPath: leftOption,
          rightOptionPath: rightOption,
          leftModelName: getDisplayName(leftOption),
          rightModelName: getDisplayName(rightOption),
          isLeftAI,
          isRightAI,
          createdAt: new Date().toISOString()
        };
        
        try {
          saveComparison(comparison);
          
          const comparisonData = {
            hash,
            taskId,
            leftOption,
            rightOption,
            url: `/compare/${hash}`
          };
          
          createdComparisons.push(comparisonData);
          existingComparisons.set(comparisonKey, comparison);
          existingComparisons.set(`${taskId}:${rightOption}:${leftOption}`, comparison);
        } catch (err) {
          console.error(`Error creating comparison for ${taskId}:`, err.message);
        }
      }
    }
    
    const allComparisons = [...createdComparisons, ...skippedComparisons];
    
    if (saveToFile && allComparisons.length > 0) {
      const linksPath = path.join(config.dataDir, `${taskId}_links.json`);
      const linkData = allComparisons.map(comp => ({
        hash: comp.hash,
        taskId: comp.taskId,
        url: `${req.protocol}://${req.get('host')}/compare/${comp.hash}`,
        models: `${comp.leftOption} vs ${comp.rightOption}`,
        isSelfComparison: comp.isSelfComparison || false
      }));
      
      fs.writeFileSync(linksPath, JSON.stringify(linkData, null, 2));
      
      // Update task mappings
      const mappingsPath = path.join(config.dataDir, 'task_mappings.json');
      let mappings = {};
      
      if (fs.existsSync(mappingsPath)) {
        try {
          mappings = JSON.parse(fs.readFileSync(mappingsPath, 'utf8'));
        } catch (err) {
          console.error('Error reading task mappings:', err);
        }
      }
      
      mappings[taskId] = linkData;
      fs.writeFileSync(mappingsPath, JSON.stringify(mappings, null, 2));
    }
    
    const response = {
      success: true,
      taskId,
      comparisonsCreated: createdComparisons.length,
      comparisonsSkipped: skippedComparisons.length,
      totalComparisons: createdComparisons.length + skippedComparisons.length,
      comparisons: allComparisons
    };
    
    if (warning) {
      response.warning = warning;
    }
    
    return res.json(response);
  } catch (error) {
    console.error('Error generating task comparisons:', error);
    return res.status(500).json({ error: 'Failed to generate comparisons' });
  }
});

// Generate comparisons for all tasks (S3 version)
router.post('/generate-all', async (req, res) => {
  try {
    const { saveToFile = false, overwriteExisting = false } = req.body;
    
    // Get all tasks from S3
    const taskDirs = await listTasks();
    
    if (taskDirs.length === 0) {
      return res.status(404).json({ error: 'No tasks found in S3 bucket' });
    }
    
    // Load existing comparisons
    const existingComparisons = new Map();
    if (!overwriteExisting && fs.existsSync(config.comparisonsDir)) {
      const existingFiles = fs.readdirSync(config.comparisonsDir)
        .filter(file => file.endsWith('.json') && file !== 'summary.json');
      
      for (const file of existingFiles) {
        try {
          const filePath = path.join(config.comparisonsDir, file);
          const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          
          if (content.taskId && content.leftOptionPath && content.rightOptionPath) {
            const key = `${content.taskId}:${content.leftOptionPath}:${content.rightOptionPath}`;
            const reverseKey = `${content.taskId}:${content.rightOptionPath}:${content.leftOptionPath}`;
            existingComparisons.set(key, content);
            existingComparisons.set(reverseKey, content);
          }
        } catch (err) {
          console.error(`Error reading existing comparison file ${file}:`, err);
        }
      }
    }
    
    // Generate comparisons for each task
    const results = [];
    const allComparisons = [];
    
    for (const taskDir of taskDirs) {
      // Get subdirectories from S3
      const subdirs = await getTaskSubdirectories(taskDir);
      
      const createdComparisons = [];
      const skippedComparisons = [];
      let taskWarning = null;
      
      // Handle single input case (likely only human artifacts, no ai_artifact)
      if (subdirs.length === 1) {
        const isHumanOnly = isHuman(subdirs[0]);
        const artifactType = isHumanOnly ? 'human artifacts only' : `only ${subdirs[0]}`;
        taskWarning = `Task ${taskDir} has ${artifactType}. Creating self-comparison.`;
        console.warn(taskWarning);
        
        const option = subdirs[0];
        const comparisonKey = `${taskDir}:${option}:${option}`;
        const existingComparison = existingComparisons.get(comparisonKey);
        
        if (!overwriteExisting && existingComparison) {
          skippedComparisons.push({
            hash: existingComparison.hash,
            taskId: taskDir,
            leftOption: option,
            rightOption: option,
            url: `/compare/${existingComparison.hash}`,
            existing: true,
            isSelfComparison: true
          });
        } else {
          const hash = generateComparisonHash(taskDir, option, option);
          const isAI = !isHuman(option);
          
          const comparison = {
            hash,
            taskId: taskDir,
            leftOptionPath: option,
            rightOptionPath: option,
            leftModelName: getDisplayName(option),
            rightModelName: getDisplayName(option),
            isLeftAI: isAI,
            isRightAI: isAI,
            isSelfComparison: true,
            createdAt: new Date().toISOString()
          };
          
          try {
            saveComparison(comparison);
            
            const comparisonData = {
              hash,
              taskId: taskDir,
              leftOption: option,
              rightOption: option,
              url: `/compare/${hash}`,
              isSelfComparison: true
            };
            
            createdComparisons.push(comparisonData);
            allComparisons.push(comparisonData);
          } catch (err) {
            console.error(`Error creating self-comparison for ${taskDir}:`, err.message);
          }
        }
      }
      
      for (let i = 0; i < subdirs.length; i++) {
        for (let j = i + 1; j < subdirs.length; j++) {
          const leftOption = subdirs[i];
          const rightOption = subdirs[j];
          
          const comparisonKey = `${taskDir}:${leftOption}:${rightOption}`;
          const existingComparison = existingComparisons.get(comparisonKey);
          
          if (!overwriteExisting && existingComparison) {
            skippedComparisons.push({
              hash: existingComparison.hash,
              taskId: taskDir,
              leftOption,
              rightOption,
              url: `/compare/${existingComparison.hash}`,
              existing: true
            });
            continue;
          }
          
          const hash = generateComparisonHash(taskDir, leftOption, rightOption);
          const isLeftAI = !isHuman(leftOption);
          const isRightAI = !isHuman(rightOption);
          
          const comparison = {
            hash,
            taskId: taskDir,
            leftOptionPath: leftOption,
            rightOptionPath: rightOption,
            leftModelName: getDisplayName(leftOption),
            rightModelName: getDisplayName(rightOption),
            isLeftAI,
            isRightAI,
            createdAt: new Date().toISOString()
          };
          
          try {
            saveComparison(comparison);
            
            const comparisonData = {
              hash,
              taskId: taskDir,
              leftOption,
              rightOption,
              url: `/compare/${hash}`
            };
            
            createdComparisons.push(comparisonData);
            allComparisons.push(comparisonData);
            existingComparisons.set(comparisonKey, comparison);
            existingComparisons.set(`${taskDir}:${rightOption}:${leftOption}`, comparison);
          } catch (err) {
            console.error(`Error creating comparison for ${taskDir}:`, err.message);
          }
        }
      }
      
      const taskResult = {
        taskDir,
        comparisonsCreated: createdComparisons.length,
        comparisonsSkipped: skippedComparisons.length,
        totalComparisons: createdComparisons.length + skippedComparisons.length,
        comparisons: [...createdComparisons, ...skippedComparisons]
      };
      
      if (taskWarning) {
        taskResult.warning = taskWarning;
      }
      
      results.push(taskResult);
    }
    
    // Save summary
    const summaryPath = path.join(config.comparisonsDir, 'summary.json');
    fs.writeFileSync(summaryPath, JSON.stringify({
      generatedAt: new Date().toISOString(),
      tasksProcessed: results.length,
      results
    }, null, 2));
    
    if (saveToFile && allComparisons.length > 0) {
      const linksPath = path.join(config.dataDir, 'all_comparison_links.json');
      const linkData = allComparisons.map(comp => ({
        hash: comp.hash,
        taskId: comp.taskId,
        url: `${req.protocol}://${req.get('host')}/compare/${comp.hash}`,
        models: `${comp.leftOption} vs ${comp.rightOption}`,
        isSelfComparison: comp.isSelfComparison || false
      }));
      
      fs.writeFileSync(linksPath, JSON.stringify(linkData, null, 2));
      
      // Update task mappings with all comparisons grouped by task
      const mappingsPath = path.join(config.dataDir, 'task_mappings.json');
      const mappings = {};
      
      // Group comparisons by task ID
      for (const comp of linkData) {
        if (!mappings[comp.taskId]) {
          mappings[comp.taskId] = [];
        }
        mappings[comp.taskId].push(comp);
      }
      
      fs.writeFileSync(mappingsPath, JSON.stringify(mappings, null, 2));
    }
    
    const totalCreated = results.reduce((sum, task) => sum + task.comparisonsCreated, 0);
    const totalSkipped = results.reduce((sum, task) => sum + (task.comparisonsSkipped || 0), 0);
    
    return res.json({
      success: true,
      tasksProcessed: results.length,
      totalComparisonsCreated: totalCreated,
      totalComparisonsSkipped: totalSkipped,
      totalComparisons: totalCreated + totalSkipped,
      results
    });
  } catch (error) {
    console.error('Error generating all comparisons:', error);
    return res.status(500).json({ error: 'Failed to generate all comparisons' });
  }
});

// Generate AI vs Human comparisons for a specific task (S3 version)
router.post('/generate-ai-vs-human/:taskId', async (req, res) => {
  try {
    const { taskId } = req.params;
    const { saveToFile = false, overwriteExisting = false, anonymize = false } = req.body;
    
    if (!taskId) {
      return res.status(400).json({ error: 'Task ID is required' });
    }
    
    // Load existing comparisons
    const existingComparisons = new Map();
    if (!overwriteExisting && fs.existsSync(config.comparisonsDir)) {
      const existingFiles = fs.readdirSync(config.comparisonsDir)
        .filter(file => file.endsWith('.json') && file !== 'summary.json');
      
      for (const file of existingFiles) {
        try {
          const filePath = path.join(config.comparisonsDir, file);
          const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          
          if (content.taskId === taskId && content.leftOptionPath && content.rightOptionPath) {
            const key = `${content.taskId}:${content.leftOptionPath}:${content.rightOptionPath}`;
            const reverseKey = `${content.taskId}:${content.rightOptionPath}:${content.leftOptionPath}`;
            existingComparisons.set(key, content);
            existingComparisons.set(reverseKey, content);
          }
        } catch (err) {
          console.error(`Error reading existing comparison file ${file}:`, err);
        }
      }
    }
    
    // Get subdirectories from S3
    const allDirs = await getTaskSubdirectories(taskId);
    
    // Separate AI and human folders
    const humanFolders = allDirs.filter(dir => isHuman(dir));
    const aiFolders = allDirs.filter(dir => !isHuman(dir));
    
    if (humanFolders.length === 0) {
      return res.status(400).json({ 
        error: 'No human folders found', 
        message: 'Task must contain at least one folder with "human" in the name'
      });
    }
    
    if (aiFolders.length === 0) {
      return res.status(400).json({ 
        error: 'No AI folders found', 
        message: 'Task must contain at least one folder without "human" in the name'
      });
    }
    
    // Generate AI vs Human pairs only
    const createdComparisons = [];
    const skippedComparisons = [];
    
    for (const aiFolder of aiFolders) {
      for (const humanFolder of humanFolders) {
        const leftOption = aiFolder;
        const rightOption = humanFolder;
        
        const comparisonKey = `${taskId}:${leftOption}:${rightOption}`;
        const existingComparison = existingComparisons.get(comparisonKey);
        
        if (!overwriteExisting && existingComparison) {
          skippedComparisons.push({
            hash: existingComparison.hash,
            taskId,
            leftOption,
            rightOption,
            url: `/compare/${existingComparison.hash}`,
            existing: true
          });
          continue;
        }
        
        const hash = generateComparisonHash(taskId, leftOption, rightOption);
        
        if (!taskId || taskId.trim() === '') {
          console.error("Empty taskId encountered in generate-ai-vs-human");
          continue;
        }
        
        const comparison = {
          hash,
          taskId,
          leftOptionPath: leftOption,
          rightOptionPath: rightOption,
          leftModelName: getDisplayName(leftOption),
          rightModelName: getDisplayName(rightOption),
          isLeftAI: true,
          isRightAI: false,
          isAIvsHuman: true,
          anonymize: anonymize,
          createdAt: new Date().toISOString()
        };
        
        try {
          saveComparison(comparison);
          
          const comparisonData = {
            hash,
            taskId,
            leftOption,
            rightOption,
            url: `/compare/${hash}`
          };
          
          createdComparisons.push(comparisonData);
          existingComparisons.set(comparisonKey, comparison);
          existingComparisons.set(`${taskId}:${rightOption}:${leftOption}`, comparison);
        } catch (err) {
          console.error(`Error creating comparison for ${taskId}:`, err.message);
        }
      }
    }
    
    const allComparisons = [...createdComparisons, ...skippedComparisons];
    
    if (saveToFile && allComparisons.length > 0) {
      const linksPath = path.join(config.dataDir, `${taskId}_ai_vs_human_links.json`);
      const linkData = allComparisons.map(comp => ({
        hash: comp.hash,
        taskId: comp.taskId,
        url: `${req.protocol}://${req.get('host')}/compare/${comp.hash}`,
        models: `${comp.leftOption} vs ${comp.rightOption}`,
        isSelfComparison: comp.isSelfComparison || false
      }));
      
      fs.writeFileSync(linksPath, JSON.stringify(linkData, null, 2));
    }
    
    return res.json({
      success: true,
      taskId,
      comparisonsCreated: createdComparisons.length,
      comparisonsSkipped: skippedComparisons.length,
      totalComparisons: createdComparisons.length + skippedComparisons.length,
      comparisons: allComparisons
    });
  } catch (error) {
    console.error('Error generating AI vs Human comparisons:', error);
    return res.status(500).json({ error: 'Failed to generate comparisons' });
  }
});

// Clear all comparisons
router.post('/clear-all', (req, res) => {
  // Same implementation as before - comparisons are stored locally
  try {
    const { confirmed } = req.body;
    
    if (!confirmed || confirmed !== 'true') {
      return res.status(400).json({ 
        error: 'Confirmation required',
        message: 'Please confirm you want to delete all comparisons by setting confirmed=true'
      });
    }
    
    const comparisonsDir = config.comparisonsDir;
    
    if (!fs.existsSync(comparisonsDir)) {
      return res.status(404).json({ error: 'Comparisons directory not found' });
    }
    
    const files = fs.readdirSync(comparisonsDir)
      .filter(file => file.endsWith('.json') && file !== 'summary.json');
    
    let deletedCount = 0;
    for (const file of files) {
      const filePath = path.join(comparisonsDir, file);
      fs.unlinkSync(filePath);
      deletedCount++;
    }
    
    const summaryPath = path.join(comparisonsDir, 'summary.json');
    fs.writeFileSync(summaryPath, JSON.stringify({
      generatedAt: new Date().toISOString(),
      tasksProcessed: 0,
      results: []
    }, null, 2));
    
    return res.json({
      success: true,
      message: `Successfully deleted ${deletedCount} comparison files`,
      deletedCount
    });
  } catch (error) {
    console.error('Error clearing comparisons:', error);
    return res.status(500).json({ error: 'Failed to clear comparisons' });
  }
});

// Clear comparisons for a specific task
router.post('/clear-task/:taskId', (req, res) => {
  // Same implementation as before - comparisons are stored locally
  try {
    const { taskId } = req.params;
    const { confirmed } = req.body;
    
    if (!taskId) {
      return res.status(400).json({ error: 'Task ID is required' });
    }
    
    if (!confirmed || confirmed !== 'true') {
      return res.status(400).json({ 
        error: 'Confirmation required',
        message: 'Please confirm you want to delete task comparisons by setting confirmed=true'
      });
    }
    
    const comparisonsDir = config.comparisonsDir;
    
    if (!fs.existsSync(comparisonsDir)) {
      return res.status(404).json({ error: 'Comparisons directory not found' });
    }
    
    const allFiles = fs.readdirSync(comparisonsDir).filter(file => file.endsWith('.json') && file !== 'summary.json');
    
    let deletedCount = 0;
    for (const file of allFiles) {
      const filePath = path.join(comparisonsDir, file);
      try {
        const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (content.taskId === taskId) {
          fs.unlinkSync(filePath);
          deletedCount++;
        }
      } catch (err) {
        console.error(`Error processing file ${file}:`, err);
      }
    }
    
    const summaryPath = path.join(comparisonsDir, 'summary.json');
    if (fs.existsSync(summaryPath)) {
      try {
        const summary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
        summary.results = summary.results.filter(result => result.taskDir !== taskId);
        fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
      } catch (err) {
        console.error('Error updating summary file:', err);
      }
    }
    
    return res.json({
      success: true,
      message: `Successfully deleted ${deletedCount} comparison files for task ${taskId}`,
      taskId,
      deletedCount
    });
  } catch (error) {
    console.error('Error clearing task comparisons:', error);
    return res.status(500).json({ error: 'Failed to clear task comparisons' });
  }
});

// Generate AI vs Human comparisons for all tasks (S3 version)
router.post('/generate-all-ai-vs-human', async (req, res) => {
  try {
    const { saveToFile = false, overwriteExisting = false, anonymize = false } = req.body;
    
    // Get all tasks from S3
    const taskDirs = await listTasks();
    
    if (taskDirs.length === 0) {
      return res.status(404).json({ error: 'No tasks found in S3 bucket' });
    }
    
    // Load existing comparisons
    const existingComparisons = new Map();
    if (!overwriteExisting && fs.existsSync(config.comparisonsDir)) {
      const existingFiles = fs.readdirSync(config.comparisonsDir)
        .filter(file => file.endsWith('.json') && file !== 'summary.json');
      
      for (const file of existingFiles) {
        try {
          const filePath = path.join(config.comparisonsDir, file);
          const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          
          if (content.taskId && content.leftOptionPath && content.rightOptionPath) {
            const key = `${content.taskId}:${content.leftOptionPath}:${content.rightOptionPath}`;
            const reverseKey = `${content.taskId}:${content.rightOptionPath}:${content.leftOptionPath}`;
            existingComparisons.set(key, content);
            existingComparisons.set(reverseKey, content);
          }
        } catch (err) {
          console.error(`Error reading existing comparison file ${file}:`, err);
        }
      }
    }
    
    // Generate comparisons for each task
    const results = [];
    const allComparisons = [];
    
    for (const taskDir of taskDirs) {
      // Get subdirectories from S3
      const allDirs = await getTaskSubdirectories(taskDir);
      
      // Separate AI and human folders
      const humanFolders = allDirs.filter(dir => isHuman(dir));
      const aiFolders = allDirs.filter(dir => !isHuman(dir));
      
      if (humanFolders.length === 0 || aiFolders.length === 0) {
        results.push({
          taskDir,
          comparisonsCreated: 0,
          comparisonsSkipped: 0,
          totalComparisons: 0,
          comparisons: [],
          skipped: true,
          reason: humanFolders.length === 0 
            ? 'No human folders found' 
            : 'No AI folders found'
        });
        continue;
      }
      
      const createdComparisons = [];
      const skippedComparisons = [];
      let taskWarning = null;
      
      for (const aiFolder of aiFolders) {
        for (const humanFolder of humanFolders) {
          const leftOption = aiFolder;
          const rightOption = humanFolder;
          
          const comparisonKey = `${taskDir}:${leftOption}:${rightOption}`;
          const existingComparison = existingComparisons.get(comparisonKey);
          
          if (!overwriteExisting && existingComparison) {
            skippedComparisons.push({
              hash: existingComparison.hash,
              taskId: taskDir,
              leftOption,
              rightOption,
              url: `/compare/${existingComparison.hash}`,
              existing: true
            });
            continue;
          }
          
          const hash = generateComparisonHash(taskDir, leftOption, rightOption);
          
          if (!taskDir || taskDir.trim() === '') {
            console.error("Empty taskDir encountered in generate-all-ai-vs-human");
            continue;
          }
          
          const comparison = {
            hash,
            taskId: taskDir,
            leftOptionPath: leftOption,
            rightOptionPath: rightOption,
            leftModelName: getDisplayName(leftOption),
            rightModelName: getDisplayName(rightOption),
            isLeftAI: true,
            isRightAI: false,
            isAIvsHuman: true,
            anonymize: anonymize,
            createdAt: new Date().toISOString()
          };
          
          try {
            saveComparison(comparison);
            
            const comparisonData = {
              hash,
              taskId: taskDir,
              leftOption,
              rightOption,
              url: `/compare/${hash}`
            };
            
            createdComparisons.push(comparisonData);
            allComparisons.push(comparisonData);
            existingComparisons.set(comparisonKey, comparison);
            existingComparisons.set(`${taskDir}:${rightOption}:${leftOption}`, comparison);
          } catch (err) {
            console.error(`Error creating comparison for ${taskDir}:`, err.message);
          }
        }
      }
      
      const taskResult = {
        taskDir,
        comparisonsCreated: createdComparisons.length,
        comparisonsSkipped: skippedComparisons.length,
        totalComparisons: createdComparisons.length + skippedComparisons.length,
        comparisons: [...createdComparisons, ...skippedComparisons]
      };
      
      if (taskWarning) {
        taskResult.warning = taskWarning;
      }
      
      results.push(taskResult);
    }
    
    // Save summary
    const summaryPath = path.join(config.comparisonsDir, 'ai_vs_human_summary.json');
    fs.writeFileSync(summaryPath, JSON.stringify({
      generatedAt: new Date().toISOString(),
      comparisonType: 'AI vs Human',
      tasksProcessed: results.length,
      results
    }, null, 2));
    
    if (saveToFile && allComparisons.length > 0) {
      const linksPath = path.join(config.dataDir, 'all_ai_vs_human_links.json');
      const linkData = allComparisons.map(comp => ({
        hash: comp.hash,
        taskId: comp.taskId,
        url: `${req.protocol}://${req.get('host')}/compare/${comp.hash}`,
        models: `${comp.leftOption} vs ${comp.rightOption}`,
        isSelfComparison: comp.isSelfComparison || false
      }));
      
      fs.writeFileSync(linksPath, JSON.stringify(linkData, null, 2));
    }
    
    const totalCreated = results.reduce((sum, task) => sum + task.comparisonsCreated, 0);
    const totalSkipped = results.reduce((sum, task) => sum + (task.comparisonsSkipped || 0), 0);
    
    return res.json({
      success: true,
      tasksProcessed: results.length,
      totalComparisonsCreated: totalCreated,
      totalComparisionsSkipped: totalSkipped,
      totalComparisons: totalCreated + totalSkipped,
      results
    });
  } catch (error) {
    console.error('Error generating AI vs Human comparisons:', error);
    return res.status(500).json({ error: 'Failed to generate AI vs Human comparisons' });
  }
});

// Generate all possible comparisons by task
router.post('/generate-comparisons', async (req, res) => {
  try {
    const { taskDir, saveToFile = false, overwriteExisting = false } = req.body;
    
    if (!taskDir) {
      return res.status(400).json({ error: 'Task directory is required' });
    }
    
    // Forward to generate-task endpoint
    req.params.taskId = taskDir;
    return router.handle(req, res, () => {});
  } catch (error) {
    console.error('Error generating comparisons:', error);
    return res.status(500).json({ error: 'Failed to generate comparisons' });
  }
});

module.exports = router;