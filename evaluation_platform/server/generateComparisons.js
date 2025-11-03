const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const config = require('./config');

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
  const filePath = path.join(config.comparisonsDir, `${comparison.hash}.json`);
  fs.writeFileSync(filePath, JSON.stringify(comparison, null, 2));
  return comparison;
};

// Main function to generate comparisons
async function generateComparisons() {
  try {
    // Create data directories if they don't exist
    if (!fs.existsSync(config.dataDir)) {
      fs.mkdirSync(config.dataDir, { recursive: true });
      console.log(`Created data directory: ${config.dataDir}`);
    }
    if (!fs.existsSync(config.comparisonsDir)) {
      fs.mkdirSync(config.comparisonsDir, { recursive: true });
      console.log(`Created comparisons directory: ${config.comparisonsDir}`);
    }
    if (!fs.existsSync(config.resultsDir)) {
      fs.mkdirSync(config.resultsDir, { recursive: true });
      console.log(`Created results directory: ${config.resultsDir}`);
    }

    const tasksDir = config.tasksDir;
    
    // Validate tasks directory exists
    if (!fs.existsSync(tasksDir)) {
      console.error('Tasks directory not found:', tasksDir);
      process.exit(1);
    }

    // Get all task directories
    const taskDirs = fs.readdirSync(tasksDir, { withFileTypes: true })
      .filter(dirent => dirent.isDirectory())
      .map(dirent => dirent.name);

    console.log(`Found ${taskDirs.length} task directories`);

    // Generate comparisons for each task directory
    const results = [];

    for (const taskDir of taskDirs) {
      console.log(`Processing task directory: ${taskDir}`);
      const taskPath = path.join(tasksDir, taskDir);
      
      // Get all model directories (expanding ai_deliverable if it exists)
      const subdirs = getModelDirectories(taskPath);

      console.log(`  Found ${subdirs.length} models/options`);

      // Generate all possible pairs (combinations of 2)
      const createdComparisons = [];

      for (let i = 0; i < subdirs.length; i++) {
        for (let j = i + 1; j < subdirs.length; j++) {
          const leftOption = subdirs[i];
          const rightOption = subdirs[j];
          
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
            
            createdComparisons.push({
              hash,
              leftOption,
              rightOption,
              url: `/compare/${hash}`
            });

            console.log(`    Created comparison: ${leftOption} vs ${rightOption} (${hash})`);
          } catch (err) {
            // Log any errors
            console.error(`    Error creating comparison: ${err.message}`);
          }
        }
      }

      results.push({
        taskDir,
        comparisonsCreated: createdComparisons.length,
        comparisons: createdComparisons
      });

      console.log(`  Created ${createdComparisons.length} comparisons for ${taskDir}`);
    }

    console.log('\nSummary:');
    console.log(`Tasks processed: ${results.length}`);
    
    const totalComparisons = results.reduce((sum, result) => sum + result.comparisonsCreated, 0);
    console.log(`Total comparisons created: ${totalComparisons}`);

    // Create a JSON file with the results
    const summaryPath = path.join(config.comparisonsDir, 'summary.json');
    fs.writeFileSync(summaryPath, JSON.stringify({
      generatedAt: new Date().toISOString(),
      tasksProcessed: results.length,
      results
    }, null, 2));
    console.log(`Results written to: ${summaryPath}`);

  } catch (error) {
    console.error('Error generating comparisons:', error);
    process.exit(1);
  }
}

// Run the main function
generateComparisons();