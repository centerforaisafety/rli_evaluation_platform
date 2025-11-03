#!/bin/bash

# Install dependencies if needed
if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
fi

# Create directories if needed
mkdir -p data/comparisons data/results public/tasks

# Generate comparisons if none exist
if [ ! -f "data/comparisons/summary.json" ]; then
  echo "Generating comparisons..."
  node server/generateComparisons.js
fi

# Build the frontend
echo "Building frontend..."
npm run build

# Start the server
echo "Starting server..."
node dist-server/index.js
