const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const config = require('../config').default;

// Function to generate a unique hash for a comparison
const generateComparisonHash = (taskId, optionA, optionB) => {
  const data = `${taskId}:${optionA}:${optionB}:${Date.now()}`;
  return crypto.createHash('sha256').update(data).digest('hex').substring(0, 12);
};

// Function to check if string contains 'human'
const isHuman = (str) => {
  return str.toLowerCase().includes('human');
};

// Function to get all model directories, expanding ai_deliverable if it exists
const getModelDirectories = (taskPath) => {
  const subdirs = fs.readdirSync(taskPath, { withFileTypes: true })
    .filter(dirent => dirent.isDirectory() && dirent.name !== 'project')
    .map(dirent => dirent.name);
  
  const models = [];
  
  for (const subdir of subdirs) {
    if (subdir === 'ai_deliverable') {
      // Expand ai_deliverable to include each AI model inside it
      const aiDeliverablePath = path.join(taskPath, 'ai_deliverable');
      const aiModels = fs.readdirSync(aiDeliverablePath, { withFileTypes: true })
        .filter(dirent => dirent.isDirectory())
        .map(dirent => `ai_deliverable/${dirent.name}`);
      models.push(...aiModels);
    } else {
      models.push(subdir);
    }
  }
  
  return models;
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
  // Ensure taskId is always valid
  if (!comparison.taskId || comparison.taskId.trim() === '') {
    console.warn(`Warning: Empty taskId detected in comparison. Using task folder name.`);
    // If taskId is empty but we have paths, try to extract it from the path
    if (comparison.leftOptionPath && comparison.leftOptionPath.includes('/')) {
      const parts = comparison.leftOptionPath.split('/');
      if (parts.length > 0) {
        comparison.taskId = parts[0]; // Use first part of path as taskId
        console.log(`Recovered taskId from path: ${comparison.taskId}`);
      }
    } else {
      console.error("Cannot save comparison with empty taskId and no path information");
      throw new Error("Cannot save comparison with empty taskId");
    }
  }
  
  // Double check to ensure we never save a comparison with "Unnamed Task"
  if (comparison.taskId === 'Unnamed Task' || comparison.taskId === 'Unnamed') {
    console.error("Attempting to save comparison with generic 'Unnamed Task' taskId");
    throw new Error("Invalid taskId: 'Unnamed Task' is not allowed");
  }
  
  const filePath = path.join(config.comparisonsDir, `${comparison.hash}.json`);
  fs.writeFileSync(filePath, JSON.stringify(comparison, null, 2));
  return comparison;
};

// Generate all possible comparisons for a given task directory
router.post('/generate-comparisons', (req, res) => {
  try {
    const { taskDir, saveToFile = false, overwriteExisting = false } = req.body;
    
    if (!taskDir) {
      return res.status(400).json({ error: 'Task directory is required' });
    }

    const taskPath = path.join(config.tasksDir, taskDir);

    // Validate task directory exists
    if (!fs.existsSync(taskPath)) {
      return res.status(404).json({ error: `Task directory not found: ${taskDir}` });
    }

    // Load existing comparisons to prevent duplicates
    const existingComparisons = new Map();
    if (!overwriteExisting && fs.existsSync(config.comparisonsDir)) {
      const existingFiles = fs.readdirSync(config.comparisonsDir)
        .filter(file => file.endsWith('.json') && file !== 'summary.json');
      
      for (const file of existingFiles) {
        try {
          const filePath = path.join(config.comparisonsDir, file);
          const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          
          // Only consider comparisons for this specific task
          if (content.taskId === taskDir && content.leftOptionPath && content.rightOptionPath) {
            const key = `${content.taskId}:${content.leftOptionPath}:${content.rightOptionPath}`;
            const reverseKey = `${content.taskId}:${content.rightOptionPath}:${content.leftOptionPath}`;
            existingComparisons.set(key, content);
            existingComparisons.set(reverseKey, content); // Also add reverse to prevent duplicates in either order
          }
        } catch (err) {
          console.error(`Error reading existing comparison file ${file}:`, err);
        }
      }
    }

    // Get all model directories (expanding ai_deliverable if it exists)
    const subdirs = getModelDirectories(taskPath);

    // Generate all possible pairs (combinations of 2)
    const createdComparisons = [];
    const skippedComparisons = [];

    for (let i = 0; i < subdirs.length; i++) {
      for (let j = i + 1; j < subdirs.length; j++) {
        const leftOption = subdirs[i];
        const rightOption = subdirs[j];
        
        // Check if this comparison already exists
        const comparisonKey = `${taskDir}:${leftOption}:${rightOption}`;
        const existingComparison = existingComparisons.get(comparisonKey);
        
        if (!overwriteExisting && existingComparison) {
          // Skip creating a duplicate and record the existing one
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
        
        // Generate unique hash for this comparison
        const hash = generateComparisonHash(taskDir, leftOption, rightOption);

        // Determine if options are AI or human
        const isLeftAI = !isHuman(leftOption);
        const isRightAI = !isHuman(rightOption);

        // Create comparison object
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

        // Save comparison to file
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
          
          // Add to map to prevent duplicates in this same generation run
          existingComparisons.set(comparisonKey, comparison);
          existingComparisons.set(`${taskDir}:${rightOption}:${leftOption}`, comparison);
        } catch (err) {
          console.error(`Error creating comparison for ${taskDir}:`, err.message);
        }
      }
    }
    
    // Combine created and skipped for file saving
    const allComparisons = [...createdComparisons, ...skippedComparisons];
    
    // Save links to a JSON file if requested
    if (saveToFile && allComparisons.length > 0) {
      const linksPath = path.join(config.dataDir, `${taskDir}_links.json`);
      const linkData = allComparisons.map(comp => ({
        hash: comp.hash,
        taskId: comp.taskId || taskDir,
        url: `/compare/${comp.hash}`,
        models: `${comp.leftOption} vs ${comp.rightOption}`
      }));
      
      fs.writeFileSync(linksPath, JSON.stringify(linkData, null, 2));
    }

    return res.json({
      success: true,
      taskDir,
      comparisonsCreated: createdComparisons.length,
      comparisonsSkipped: skippedComparisons.length,
      totalComparisons: createdComparisons.length + skippedComparisons.length,
      comparisons: allComparisons
    });
  } catch (error) {
    console.error('Error generating comparisons:', error);
    return res.status(500).json({ error: 'Failed to generate comparisons' });
  }
});

// Generate comparisons for a specific task
router.post('/generate-task/:taskId', (req, res) => {
  try {
    const { taskId } = req.params;
    const { saveToFile = false, overwriteExisting = false } = req.body;
    
    if (!taskId) {
      return res.status(400).json({ error: 'Task ID is required' });
    }
    
    const taskPath = path.join(config.tasksDir, taskId);
    
    // Validate task directory exists
    if (!fs.existsSync(taskPath)) {
      return res.status(404).json({ error: `Task directory not found: ${taskId}` });
    }

    // Load existing comparisons to prevent duplicates
    const existingComparisons = new Map();
    if (!overwriteExisting && fs.existsSync(config.comparisonsDir)) {
      const existingFiles = fs.readdirSync(config.comparisonsDir)
        .filter(file => file.endsWith('.json') && file !== 'summary.json');
      
      for (const file of existingFiles) {
        try {
          const filePath = path.join(config.comparisonsDir, file);
          const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          
          // Only consider comparisons for this specific task
          if (content.taskId === taskId && content.leftOptionPath && content.rightOptionPath) {
            const key = `${content.taskId}:${content.leftOptionPath}:${content.rightOptionPath}`;
            const reverseKey = `${content.taskId}:${content.rightOptionPath}:${content.leftOptionPath}`;
            existingComparisons.set(key, content);
            existingComparisons.set(reverseKey, content); // Also add reverse to prevent duplicates in either order
          }
        } catch (err) {
          console.error(`Error reading existing comparison file ${file}:`, err);
        }
      }
    }
    
    // Get all subdirectories in the task directory (these are the options/models)
    const subdirs = fs.readdirSync(taskPath, { withFileTypes: true })
      .filter(dirent => dirent.isDirectory() && dirent.name !== 'project')
      .map(dirent => dirent.name);
    
    // Generate all possible pairs (combinations of 2)
    const createdComparisons = [];
    const skippedComparisons = [];
    
    for (let i = 0; i < subdirs.length; i++) {
      for (let j = i + 1; j < subdirs.length; j++) {
        const leftOption = subdirs[i];
        const rightOption = subdirs[j];
        
        // Check if this comparison already exists
        const comparisonKey = `${taskId}:${leftOption}:${rightOption}`;
        const existingComparison = existingComparisons.get(comparisonKey);
        
        if (!overwriteExisting && existingComparison) {
          // Skip creating a duplicate and record the existing one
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
        
        // Generate unique hash for this comparison
        const hash = generateComparisonHash(taskId, leftOption, rightOption);
        
        // Determine if options are AI or human
        const isLeftAI = !isHuman(leftOption);
        const isRightAI = !isHuman(rightOption);
        
        // Create comparison object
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
        
        // Save comparison to file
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
          
          // Add to map to prevent duplicates in this same generation run
          existingComparisons.set(comparisonKey, comparison);
          existingComparisons.set(`${taskId}:${rightOption}:${leftOption}`, comparison);
        } catch (err) {
          console.error(`Error creating comparison for ${taskId}:`, err.message);
        }
      }
    }
    
    // Combine created and skipped for file saving
    const allComparisons = [...createdComparisons, ...skippedComparisons];
    
    // Save links to a JSON file if requested
    if (saveToFile && allComparisons.length > 0) {
      const linksPath = path.join(config.dataDir, `${taskId}_links.json`);
      const linkData = allComparisons.map(comp => ({
        hash: comp.hash,
        taskId: comp.taskId,
        url: `${req.protocol}://${req.get('host')}/compare/${comp.hash}`,
        models: `${comp.leftOption} vs ${comp.rightOption}`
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
    console.error('Error generating task comparisons:', error);
    return res.status(500).json({ error: 'Failed to generate comparisons' });
  }
});

// Generate comparisons for all task directories
router.post('/generate-all', (req, res) => {
  try {
    const { saveToFile = false, overwriteExisting = false } = req.body;
    const tasksDir = config.tasksDir;
    
    // Validate tasks directory exists
    if (!fs.existsSync(tasksDir)) {
      return res.status(404).json({ error: 'Tasks directory not found' });
    }

    // Get all task directories (all directories in the tasks folder)
    const taskDirs = fs.readdirSync(tasksDir, { withFileTypes: true })
      .filter(dirent => dirent.isDirectory())
      .map(dirent => dirent.name);

    // Load existing comparisons to prevent duplicates
    const existingComparisons = new Map();
    if (!overwriteExisting && fs.existsSync(config.comparisonsDir)) {
      const existingFiles = fs.readdirSync(config.comparisonsDir)
        .filter(file => file.endsWith('.json') && file !== 'summary.json');
      
      for (const file of existingFiles) {
        try {
          const filePath = path.join(config.comparisonsDir, file);
          const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          
          // Create a unique key for each comparison to check against
          if (content.taskId && content.leftOptionPath && content.rightOptionPath) {
            const key = `${content.taskId}:${content.leftOptionPath}:${content.rightOptionPath}`;
            const reverseKey = `${content.taskId}:${content.rightOptionPath}:${content.leftOptionPath}`;
            existingComparisons.set(key, content);
            existingComparisons.set(reverseKey, content); // Also add reverse to prevent duplicates in either order
          }
        } catch (err) {
          console.error(`Error reading existing comparison file ${file}:`, err);
        }
      }
    }

    // Generate comparisons for each task directory
    const results = [];
    const allComparisons = [];
    const totalExisting = existingComparisons.size / 2; // Divide by 2 because we store both directions

    for (const taskDir of taskDirs) {
      const taskPath = path.join(tasksDir, taskDir);
      
      // Get all model directories (expanding ai_deliverable if it exists)
      const subdirs = getModelDirectories(taskPath);

      // Generate all possible pairs (combinations of 2)
      const createdComparisons = [];
      const skippedComparisons = [];

      for (let i = 0; i < subdirs.length; i++) {
        for (let j = i + 1; j < subdirs.length; j++) {
          const leftOption = subdirs[i];
          const rightOption = subdirs[j];
          
          // Check if this comparison already exists
          const comparisonKey = `${taskDir}:${leftOption}:${rightOption}`;
          const existingComparison = existingComparisons.get(comparisonKey);
          
          if (!overwriteExisting && existingComparison) {
            // Skip creating a duplicate and record the existing one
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
          
          // Generate unique hash for this comparison
          const hash = generateComparisonHash(taskDir, leftOption, rightOption);

          // Determine if options are AI or human
          const isLeftAI = !isHuman(leftOption);
          const isRightAI = !isHuman(rightOption);

          // Create comparison object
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

          // Save comparison to file
          try {
            saveComparison(comparison);
            
            const comparisonData = {
              hash,
              taskId: taskDir,  // Ensure this is a valid task directory name
              leftOption,
              rightOption,
              url: `/compare/${hash}`
            };
            
            createdComparisons.push(comparisonData);
            allComparisons.push(comparisonData);
            
            // Add to map to prevent duplicates in this same generation run
            existingComparisons.set(comparisonKey, comparison);
            existingComparisons.set(`${taskDir}:${rightOption}:${leftOption}`, comparison);
          } catch (err) {
            // Log any errors
            console.error(`Error creating comparison for ${taskDir}:`, err.message);
          }
        }
      }

      // Include both created and skipped in the result
      results.push({
        taskDir,
        comparisonsCreated: createdComparisons.length,
        comparisonsSkipped: skippedComparisons.length,
        totalComparisons: createdComparisons.length + skippedComparisons.length,
        comparisons: [...createdComparisons, ...skippedComparisons]
      });
    }

    // Save a summary file
    const summaryPath = path.join(config.comparisonsDir, 'summary.json');
    fs.writeFileSync(summaryPath, JSON.stringify({
      generatedAt: new Date().toISOString(),
      tasksProcessed: results.length,
      results
    }, null, 2));
    
    // Save links to a JSON file if requested
    if (saveToFile && allComparisons.length > 0) {
      const linksPath = path.join(config.dataDir, 'all_comparison_links.json');
      const linkData = allComparisons.map(comp => ({
        hash: comp.hash,
        taskId: comp.taskId,
        url: `${req.protocol}://${req.get('host')}/compare/${comp.hash}`,
        models: `${comp.leftOption} vs ${comp.rightOption}`
      }));
      
      fs.writeFileSync(linksPath, JSON.stringify(linkData, null, 2));
    }

    // Count total comparisons created and skipped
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

// Clear all comparisons
router.post('/clear-all', (req, res) => {
  try {
    const { confirmed } = req.body;
    
    if (!confirmed || confirmed !== 'true') {
      return res.status(400).json({ 
        error: 'Confirmation required',
        message: 'Please confirm you want to delete all comparisons by setting confirmed=true'
      });
    }
    
    // Get the comparisons directory
    const comparisonsDir = config.comparisonsDir;
    
    // Check if directory exists
    if (!fs.existsSync(comparisonsDir)) {
      return res.status(404).json({ error: 'Comparisons directory not found' });
    }
    
    // Get all JSON files
    const files = fs.readdirSync(comparisonsDir)
      .filter(file => file.endsWith('.json') && file !== 'summary.json');
    
    // Delete each file
    let deletedCount = 0;
    for (const file of files) {
      const filePath = path.join(comparisonsDir, file);
      fs.unlinkSync(filePath);
      deletedCount++;
    }
    
    // Create new empty summary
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
    
    // Get the comparisons directory
    const comparisonsDir = config.comparisonsDir;
    
    // Check if directory exists
    if (!fs.existsSync(comparisonsDir)) {
      return res.status(404).json({ error: 'Comparisons directory not found' });
    }
    
    // Get all comparison files
    const allFiles = fs.readdirSync(comparisonsDir).filter(file => file.endsWith('.json') && file !== 'summary.json');
    
    // Get the contents of each file and filter by taskId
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
    
    // Also update the summary file if it exists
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

// Generate AI vs Human comparisons only
router.post('/generate-ai-vs-human/:taskId', (req, res) => {
  try {
    const { taskId } = req.params;
    const { saveToFile = false, overwriteExisting = false, anonymize = false } = req.body;
    
    if (!taskId) {
      return res.status(400).json({ error: 'Task ID is required' });
    }
    
    const taskPath = path.join(config.tasksDir, taskId);
    
    // Validate task directory exists
    if (!fs.existsSync(taskPath)) {
      return res.status(404).json({ error: `Task directory not found: ${taskId}` });
    }

    // Load existing comparisons to prevent duplicates
    const existingComparisons = new Map();
    if (!overwriteExisting && fs.existsSync(config.comparisonsDir)) {
      const existingFiles = fs.readdirSync(config.comparisonsDir)
        .filter(file => file.endsWith('.json') && file !== 'summary.json');
      
      for (const file of existingFiles) {
        try {
          const filePath = path.join(config.comparisonsDir, file);
          const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          
          // Only consider comparisons for this specific task
          if (content.taskId === taskId && content.leftOptionPath && content.rightOptionPath) {
            const key = `${content.taskId}:${content.leftOptionPath}:${content.rightOptionPath}`;
            const reverseKey = `${content.taskId}:${content.rightOptionPath}:${content.leftOptionPath}`;
            existingComparisons.set(key, content);
            existingComparisons.set(reverseKey, content); // Also add reverse to prevent duplicates in either order
          }
        } catch (err) {
          console.error(`Error reading existing comparison file ${file}:`, err);
        }
      }
    }
    
    // Get all model directories (expanding ai_deliverable if it exists)
    const allDirs = getModelDirectories(taskPath);
    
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
        // Always put AI first (as leftOption) and human second (as rightOption) for consistency
        const leftOption = aiFolder;
        const rightOption = humanFolder;
        
        // Check if this comparison already exists
        const comparisonKey = `${taskId}:${leftOption}:${rightOption}`;
        const existingComparison = existingComparisons.get(comparisonKey);
        
        if (!overwriteExisting && existingComparison) {
          // Skip creating a duplicate and record the existing one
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
        
        // Generate unique hash for this comparison
        const hash = generateComparisonHash(taskId, leftOption, rightOption);
        
        // Create comparison object with anonymize flag if needed
        // Ensure taskId is not empty
        if (!taskId || taskId.trim() === '') {
          console.error("Empty taskId encountered in generate-ai-vs-human");
          continue; // Skip this combination since we can't create a valid comparison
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
          isAIvsHuman: true, // Indicate this is an AI vs Human comparison
          anonymize: anonymize, // Set anonymize flag based on request parameter
          createdAt: new Date().toISOString()
        };
        
        // Save comparison to file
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
          
          // Add to map to prevent duplicates in this same generation run
          existingComparisons.set(comparisonKey, comparison);
          existingComparisons.set(`${taskId}:${rightOption}:${leftOption}`, comparison);
        } catch (err) {
          console.error(`Error creating comparison for ${taskId}:`, err.message);
        }
      }
    }
    
    // Combine created and skipped for file saving
    const allComparisons = [...createdComparisons, ...skippedComparisons];
    
    // Save links to a JSON file if requested
    if (saveToFile && allComparisons.length > 0) {
      const linksPath = path.join(config.dataDir, `${taskId}_ai_vs_human_links.json`);
      const linkData = allComparisons.map(comp => ({
        hash: comp.hash,
        taskId: comp.taskId,
        url: `${req.protocol}://${req.get('host')}/compare/${comp.hash}`,
        models: `${comp.leftOption} vs ${comp.rightOption}`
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

// Generate AI vs Human comparisons for all tasks
router.post('/generate-all-ai-vs-human', (req, res) => {
  try {
    const { saveToFile = false, overwriteExisting = false, anonymize = false } = req.body;
    const tasksDir = config.tasksDir;
    
    // Validate tasks directory exists
    if (!fs.existsSync(tasksDir)) {
      return res.status(404).json({ error: 'Tasks directory not found' });
    }

    // Get all task directories (all directories in the tasks folder)
    const taskDirs = fs.readdirSync(tasksDir, { withFileTypes: true })
      .filter(dirent => dirent.isDirectory())
      .map(dirent => dirent.name);

    // Load existing comparisons to prevent duplicates
    const existingComparisons = new Map();
    if (!overwriteExisting && fs.existsSync(config.comparisonsDir)) {
      const existingFiles = fs.readdirSync(config.comparisonsDir)
        .filter(file => file.endsWith('.json') && file !== 'summary.json');
      
      for (const file of existingFiles) {
        try {
          const filePath = path.join(config.comparisonsDir, file);
          const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          
          // Create a unique key for each comparison to check against
          if (content.taskId && content.leftOptionPath && content.rightOptionPath) {
            const key = `${content.taskId}:${content.leftOptionPath}:${content.rightOptionPath}`;
            const reverseKey = `${content.taskId}:${content.rightOptionPath}:${content.leftOptionPath}`;
            existingComparisons.set(key, content);
            existingComparisons.set(reverseKey, content); // Also add reverse to prevent duplicates in either order
          }
        } catch (err) {
          console.error(`Error reading existing comparison file ${file}:`, err);
        }
      }
    }

    // Generate comparisons for each task directory
    const results = [];
    const allComparisons = [];

    for (const taskDir of taskDirs) {
      const taskPath = path.join(tasksDir, taskDir);
      
      // Get all model directories (expanding ai_deliverable if it exists)
      const allDirs = getModelDirectories(taskPath);
      
      // Separate AI and human folders
      const humanFolders = allDirs.filter(dir => isHuman(dir));
      const aiFolders = allDirs.filter(dir => !isHuman(dir));
      
      // Skip tasks with no human or AI folders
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
      
      // Generate AI vs Human pairs only
      const createdComparisons = [];
      const skippedComparisons = [];
      
      for (const aiFolder of aiFolders) {
        for (const humanFolder of humanFolders) {
          // Always put AI first (as leftOption) and human second (as rightOption) for consistency
          const leftOption = aiFolder;
          const rightOption = humanFolder;
          
          // Check if this comparison already exists
          const comparisonKey = `${taskDir}:${leftOption}:${rightOption}`;
          const existingComparison = existingComparisons.get(comparisonKey);
          
          if (!overwriteExisting && existingComparison) {
            // Skip creating a duplicate and record the existing one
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
          
          // Generate unique hash for this comparison
          const hash = generateComparisonHash(taskDir, leftOption, rightOption);
          
          // Create comparison object with explicit taskId and anonymize flag if needed
          // Ensure taskDir is not empty
          if (!taskDir || taskDir.trim() === '') {
            console.error("Empty taskDir encountered in generate-all-ai-vs-human");
            continue; // Skip this combination since we can't create a valid comparison
          }
          
          const comparison = {
            hash,
            taskId: taskDir, // Make sure taskDir is the valid task directory name
            leftOptionPath: leftOption,
            rightOptionPath: rightOption,
            leftModelName: getDisplayName(leftOption),
            rightModelName: getDisplayName(rightOption),
            isLeftAI: true,
            isRightAI: false,
            isAIvsHuman: true, // Indicate this is an AI vs Human comparison
            anonymize: anonymize, // Set anonymize flag based on request parameter
            createdAt: new Date().toISOString()
          };
          
          // Save comparison to file
          try {
            saveComparison(comparison);
            
            const comparisonData = {
              hash,
              taskId: taskDir,  // Ensure this is a valid task directory name
              leftOption,
              rightOption,
              url: `/compare/${hash}`
            };
            
            createdComparisons.push(comparisonData);
            allComparisons.push(comparisonData);
            
            // Add to map to prevent duplicates in this same generation run
            existingComparisons.set(comparisonKey, comparison);
            existingComparisons.set(`${taskDir}:${rightOption}:${leftOption}`, comparison);
          } catch (err) {
            console.error(`Error creating comparison for ${taskDir}:`, err.message);
          }
        }
      }
      
      // Include both created and skipped in the result
      results.push({
        taskDir,
        comparisonsCreated: createdComparisons.length,
        comparisonsSkipped: skippedComparisons.length,
        totalComparisons: createdComparisons.length + skippedComparisons.length,
        comparisons: [...createdComparisons, ...skippedComparisons]
      });
    }

    // Save a summary file
    const summaryPath = path.join(config.comparisonsDir, 'ai_vs_human_summary.json');
    fs.writeFileSync(summaryPath, JSON.stringify({
      generatedAt: new Date().toISOString(),
      comparisonType: 'AI vs Human',
      tasksProcessed: results.length,
      results
    }, null, 2));
    
    // Save links to a JSON file if requested
    if (saveToFile && allComparisons.length > 0) {
      const linksPath = path.join(config.dataDir, 'all_ai_vs_human_links.json');
      const linkData = allComparisons.map(comp => ({
        hash: comp.hash,
        taskId: comp.taskId,
        url: `${req.protocol}://${req.get('host')}/compare/${comp.hash}`,
        models: `${comp.leftOption} vs ${comp.rightOption}`
      }));
      
      fs.writeFileSync(linksPath, JSON.stringify(linkData, null, 2));
    }

    // Count total comparisons created and skipped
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
    console.error('Error generating AI vs Human comparisons:', error);
    return res.status(500).json({ error: 'Failed to generate AI vs Human comparisons' });
  }
});

module.exports = router;