const fs = require('fs');
const path = require('path');
const config = require('./config');

/**
 * Script to create a new task directory structure with sample files
 * Usage:
 *   node createTaskStructure.js "Task Name" "Model1,Model2,human1"
 *   node createTaskStructure.js --file /path/to/task.json
 */

// Parse arguments or JSON file
let taskName;
let modelsArg;
if (process.argv.includes('--file')) {
  const idx = process.argv.indexOf('--file');
  const filePath = process.argv[idx + 1];
  if (!filePath || !fs.existsSync(filePath)) {
    console.error(`File not found: ${filePath}`);
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  taskName = data.taskName || data.name;
  modelsArg = Array.isArray(data.models) ? data.models.join(',') : data.models;
} else {
  taskName = process.argv[2];
  modelsArg = process.argv[3];
}

if (!taskName || !modelsArg) {
  console.error('Usage: node createTaskStructure.js "Task Name" "Model1,Model2,human1"');
  console.error('   or: node createTaskStructure.js --file /path/to/task.json');
  process.exit(1);
}

// Parse the models list
const models = modelsArg.split(',').map(model => model.trim());

// Create task directory structure
const tasksDir = config.tasksDir;
const taskDir = path.join(tasksDir, taskName);

// Create directories
console.log(`Creating task directory: ${taskDir}`);

// Create the public/tasks directory if it doesn't exist
if (!fs.existsSync(tasksDir)) {
  fs.mkdirSync(tasksDir, { recursive: true });
}

// Create the task directory
if (!fs.existsSync(taskDir)) {
  fs.mkdirSync(taskDir);
} else {
  console.warn(`Task directory already exists: ${taskDir}`);
}

// Create brief directory
const briefDir = path.join(taskDir, 'brief');
if (!fs.existsSync(briefDir)) {
  fs.mkdirSync(briefDir);
}

// Create sample brief.md
const briefPath = path.join(briefDir, 'brief.md');
if (!fs.existsSync(briefPath)) {
  const briefContent = `# ${taskName}

## Task Description
This is a sample task description. Replace this content with your actual task brief.

## Requirements
- Requirement 1
- Requirement 2
- Requirement 3

## Instructions
Provide detailed instructions for the task here.
`;
  fs.writeFileSync(briefPath, briefContent);
  console.log(`Created sample brief: ${briefPath}`);
}

// Create model directories
for (const model of models) {
  const modelDir = path.join(taskDir, model);
  if (!fs.existsSync(modelDir)) {
    fs.mkdirSync(modelDir);
    console.log(`Created model directory: ${modelDir}`);
    
    // Create a sample text file in each model directory
    const sampleFilePath = path.join(modelDir, 'sample.txt');
    fs.writeFileSync(sampleFilePath, `This is a sample file for ${model} in ${taskName}.\n\nReplace with actual model outputs.`);
    console.log(`Created sample file: ${sampleFilePath}`);
  } else {
    console.warn(`Model directory already exists: ${modelDir}`);
  }
}

console.log('\nTask directory structure created successfully!');
console.log(`Now place your AI model outputs and human samples in the respective directories:\n${models.map(model => `- ${path.join(taskDir, model)}`).join('\n')}`);
console.log('\nThen run the comparison generator:');
console.log('node server/generateComparisons.js');