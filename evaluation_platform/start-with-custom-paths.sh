#!/bin/bash

# Default paths
DEFAULT_TASKS_DIR="$(pwd)/public/tasks"
DEFAULT_DATA_DIR="$(pwd)/data"
DEFAULT_PORT=5000

# Parse command line arguments
while [[ $# -gt 0 ]]; do
  case $1 in
    --tasks-dir=*)
      TASKS_DIR="${1#*=}"
      shift
      ;;
    --data-dir=*)
      DATA_DIR="${1#*=}"
      shift
      ;;
    --port=*)
      PORT="${1#*=}"
      shift
      ;;
    -h|--help)
      echo "Usage: $0 [options]"
      echo ""
      echo "Options:"
      echo "  --tasks-dir=PATH    Directory containing task data (default: $DEFAULT_TASKS_DIR)"
      echo "  --data-dir=PATH     Directory for storing comparison and result data (default: $DEFAULT_DATA_DIR)"
      echo "  --port=PORT         Port to run the server on (default: $DEFAULT_PORT)"
      echo "  -h, --help          Show this help message and exit"
      exit 0
      ;;
    *)
      echo "Unknown option: $1"
      echo "Use --help for usage information"
      exit 1
      ;;
  esac
done

# Set default values if not provided
TASKS_DIR=${TASKS_DIR:-$DEFAULT_TASKS_DIR}
DATA_DIR=${DATA_DIR:-$DEFAULT_DATA_DIR}
PORT=${PORT:-$DEFAULT_PORT}

# Ensure absolute paths
if [[ ! $TASKS_DIR = /* ]]; then
  TASKS_DIR="$(pwd)/$TASKS_DIR"
fi

if [[ ! $DATA_DIR = /* ]]; then
  DATA_DIR="$(pwd)/$DATA_DIR"
fi

# Display configuration
echo "Starting server with the following configuration:"
echo "  Tasks directory: $TASKS_DIR"
echo "  Data directory:  $DATA_DIR"
echo "  Port:            $PORT"

# Create directories if needed
mkdir -p "$DATA_DIR/comparisons" "$DATA_DIR/results"

# Check if tasks directory exists
if [ ! -d "$TASKS_DIR" ]; then
  echo "WARNING: Tasks directory does not exist: $TASKS_DIR"
  echo "Please create it and add task data before generating comparisons"
  mkdir -p "$TASKS_DIR"
fi

# Install dependencies if needed
if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
fi

# Build the frontend
echo "Building frontend..."
npm run build

# Start the server with environment variables
echo "Starting server..."
TASKS_DIR="$TASKS_DIR" DATA_DIR="$DATA_DIR" PORT="$PORT" node dist-server/index.js
