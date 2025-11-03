# Command Line Workflow Guide

This guide is for **admins and collaborators** who need to manage comparisons and generate evaluation links using command-line tools.

**Note**: Evaluators do not need command-line access or tokens. They simply click the comparison links you send them and complete evaluations in their web browser.

## Prerequisites

- Server running at `http://localhost:5000` (or your deployed URL)
- Admin password set in `.env` file
- `curl` and `jq` installed (for JSON formatting)
- Admin or collaborator access

## Authentication

### 1. Login as Admin

```bash
# Login with admin password
TOKEN=$(curl -s -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"password": "your-admin-password"}' | jq -r '.token')

# Export token for use in subsequent commands
export AUTH_TOKEN=$TOKEN
```

### 2. Generate Access Tokens (Optional)

```bash
# Generate access tokens if you want to share with collaborators
# Note: Evaluators don't need tokens - they just need the direct links
curl -X POST http://localhost:5000/api/auth/generate-token \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -H "Content-Type: application/json" | jq
```

## Generating Comparisons

### 1. Generate All Human vs AI Comparisons

```bash
# Generate all AI vs Human comparisons with file output
curl -X POST http://localhost:5000/api/generator/generate-all-ai-vs-human \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"saveToFile": true}' | jq
```

### 2. Generate Comparisons for Specific Task

```bash
# Generate AI vs Human comparisons for a specific task
TASK_ID="task001-Academic_Research_Writing_Lit_Review_Vit_D_Older_Adults"
curl -X POST http://localhost:5000/api/generator/generate-ai-vs-human/$TASK_ID \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"saveToFile": true}' | jq
```

### 3. Generate All Possible Comparisons

```bash
# Generate all comparisons (AI vs AI, Human vs Human, AI vs Human)
curl -X POST http://localhost:5000/api/generator/generate-all \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"saveToFile": true}' | jq
```

## Querying Comparisons

### 1. Get All Comparison Links

```bash
# Get all comparison links as JSON
curl -X GET http://localhost:5000/api/comparisons/links/all \
  -H "Authorization: Bearer $AUTH_TOKEN" | jq

# Download as text file (one URL per line)
curl -X GET "http://localhost:5000/api/comparisons/links/all?format=txt" \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -o all_links.txt

# Download as CSV
curl -X GET "http://localhost:5000/api/comparisons/links/all?format=csv" \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -o all_links.csv
```

### 2. Get Incomplete Comparisons

```bash
# Get incomplete comparisons (default: requires 1 completion)
curl -X GET http://localhost:5000/api/comparisons/links/incomplete \
  -H "Authorization: Bearer $AUTH_TOKEN" | jq

# Get incomplete comparisons requiring 3 completions
curl -X GET "http://localhost:5000/api/comparisons/links/incomplete?requiredCompletions=3" \
  -H "Authorization: Bearer $AUTH_TOKEN" | jq

# Download incomplete links with base URL for sharing
BASE_URL="https://your-app.fly.dev"
curl -X GET "http://localhost:5000/api/comparisons/links/incomplete?format=txt&baseUrl=$BASE_URL" \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -o incomplete_links.txt
```

### 3. Get AI vs Human Comparisons Only

```bash
# Get all AI vs Human comparison links
curl -X GET http://localhost:5000/api/comparisons/links/ai-vs-human \
  -H "Authorization: Bearer $AUTH_TOKEN" | jq

# Get incomplete AI vs Human comparisons
curl -X GET "http://localhost:5000/api/comparisons/links/incomplete-ai-vs-human?requiredCompletions=3" \
  -H "Authorization: Bearer $AUTH_TOKEN" | jq
```

## Managing Settings

### 1. Update Required Completions

```bash
# Set required completions to 3
curl -X PATCH http://localhost:5000/api/settings/requiredCompletions \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"value": 3}' | jq

# Or update multiple settings at once
curl -X PUT http://localhost:5000/api/settings \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"requiredCompletions": 3, "viewMode": "grid"}' | jq
```

### 2. Get Current Settings

```bash
curl -X GET http://localhost:5000/api/settings \
  -H "Authorization: Bearer $AUTH_TOKEN" | jq
```

## Complete Workflow Example

Here's a complete workflow for admins to set up comparisons and distribute links to evaluators:

```bash
# 1. Set environment variables
export SERVER_URL="http://localhost:5000"
export ADMIN_PASSWORD="your-admin-password"
export REQUIRED_COMPLETIONS=3

# 2. Login as admin
export AUTH_TOKEN=$(curl -s -X POST $SERVER_URL/api/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"password\": \"$ADMIN_PASSWORD\"}" | jq -r '.token')

# 3. Update required completions
curl -X PATCH $SERVER_URL/api/settings/requiredCompletions \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"value\": $REQUIRED_COMPLETIONS}" | jq

# 4. Generate all AI vs Human comparisons
curl -X POST $SERVER_URL/api/generator/generate-all-ai-vs-human \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"saveToFile": true}' | jq

# 5. (Optional) Generate access tokens for collaborators
# Note: Skip this if evaluators will only use direct links
# for i in {1..5}; do
#   echo "Token for Collaborator $i:"
#   curl -s -X POST $SERVER_URL/api/auth/generate-token \
#     -H "Authorization: Bearer $AUTH_TOKEN" \
#     -H "Content-Type: application/json" | jq -r '.token'
#   echo ""
# done > collaborator_tokens.txt

# 6. Get all incomplete comparison links
curl -X GET "$SERVER_URL/api/comparisons/links/incomplete?requiredCompletions=$REQUIRED_COMPLETIONS&format=txt&baseUrl=$SERVER_URL" \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -o incomplete_links.txt

# 7. Split links among evaluators (example with 5 evaluators)
split -n 5 incomplete_links.txt evaluator_links_

echo "Setup complete!"
echo "- Generated comparisons: see output above"
echo "- Incomplete links saved to: incomplete_links.txt"
echo "- Split links saved to: evaluator_links_*"
echo ""
echo "Share these link files with your evaluators."
echo "They can simply click each link to complete evaluations."
```

## Monitoring Progress

```bash
# Check completion progress
curl -X GET "$SERVER_URL/api/comparisons/links/incomplete?requiredCompletions=$REQUIRED_COMPLETIONS" \
  -H "Authorization: Bearer $AUTH_TOKEN" | jq '.total'

# Get detailed status
curl -X GET $SERVER_URL/api/comparisons \
  -H "Authorization: Bearer $AUTH_TOKEN" | jq 'length'
```

## Clearing Comparisons

```bash
# Clear all comparisons (requires confirmation)
curl -X POST $SERVER_URL/api/generator/clear-all \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"confirmed": "true"}' | jq

# Clear comparisons for a specific task
curl -X POST $SERVER_URL/api/generator/clear-task/$TASK_ID \
  -H "Authorization: Bearer $AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"confirmed": "true"}' | jq
```

## Remote Server Usage

When using a remote server, simply replace `http://localhost:5000` with your server URL:

```bash
export SERVER_URL="https://your-app.fly.dev"
# Then use $SERVER_URL in all commands
```

## Tips for Admins

1. Use `jq` to format and filter JSON responses
2. Save URLs to files for easy distribution to evaluators
3. Use `split` command to divide links among multiple evaluators
4. Set up aliases for common commands in your shell
5. Use `watch` to monitor progress: `watch -n 60 'curl -s -X GET ... | jq .total'`

## What Evaluators See

When evaluators click a comparison link:
1. They see a simple login page asking for a password or token
2. After entering the password/token you provide, they see the comparison
3. They can select their preference and submit
4. The system tracks completion automatically

Evaluators never need to:
- Use the command line
- Generate their own tokens
- Access the admin dashboard
- Understand the technical setup