#!/usr/bin/env python3
"""
RLI Evaluation Platform Setup Script

One-command setup for the RLI Evaluation Platform with the RLI Public Set.
Automates downloading datasets, configuring environment, and installing dependencies.

Features:
- Checks for existing datasets before redownloading (saves time)
- Clean flag to reset repository to initial state
- Support for S3 storage mode and Fly.io deployment
- Optional example AI deliverables from frontier models
"""

import argparse
import os
import sys
import shutil
import secrets
import subprocess
from pathlib import Path
from typing import Optional, Tuple

try:
    from huggingface_hub import HfApi, snapshot_download
except ImportError:
    print("⚠️  huggingface_hub not found. Installing...")
    subprocess.run([sys.executable, "-m", "pip", "install", "huggingface_hub"], check=True)
    from huggingface_hub import HfApi, snapshot_download

# Configuration
SCRIPT_DIR = Path(__file__).parent
EVAL_PLATFORM_DIR = SCRIPT_DIR / "evaluation_platform"
DEFAULT_BENCHMARK_DIR = SCRIPT_DIR / "benchmarks"
ENV_FILE = EVAL_PLATFORM_DIR / ".env"


def print_header(text: str):
    """Print a formatted header."""
    print(f"\n{'='*60}")
    print(f"  {text}")
    print(f"{'='*60}\n")


def print_step(step: int, total: int, text: str):
    """Print a step indicator."""
    print(f"[{step}/{total}] {text}")


def check_command(cmd: str) -> bool:
    """Check if a command exists."""
    return shutil.which(cmd) is not None


def run_command(cmd: list, check: bool = True, capture: bool = False, cwd: str = None) -> Optional[subprocess.CompletedProcess]:
    """Run a command and handle errors."""
    try:
        if capture:
            return subprocess.run(cmd, check=check, capture_output=True, text=True, cwd=cwd)
        else:
            return subprocess.run(cmd, check=check, cwd=cwd)
    except subprocess.CalledProcessError as e:
        print(f"❌ Command failed: {' '.join(cmd)}")
        print(f"   Error: {e}")
        return None


def check_dependencies() -> Tuple[bool, list]:
    """Check if required dependencies are installed."""
    print_step(1, 10, "Checking dependencies...")
    
    missing = []
    
    # Check Node.js
    if check_command("node"):
        result = run_command(["node", "--version"], capture=True)
        if result:
            print(f"  ✅ Node.js {result.stdout.strip()} found")
    else:
        print("  ❌ Node.js not found")
        missing.append("Node.js (https://nodejs.org/)")
    
    # Check npm
    if check_command("npm"):
        result = run_command(["npm", "--version"], capture=True)
        if result:
            print(f"  ✅ npm {result.stdout.strip()} found")
    else:
        print("  ❌ npm not found")
        missing.append("npm (bundled with Node.js)")
    
    # Check HuggingFace CLI
    if not check_command("huggingface-cli"):
        print("  ⚠️  HuggingFace CLI not found. Installing...")
        result = run_command([sys.executable, "-m", "pip", "install", "huggingface-cli"], check=False)
        if result and result.returncode == 0:
            print("  ✅ HuggingFace CLI installed")
        else:
            print("  ❌ Failed to install HuggingFace CLI")
            missing.append("huggingface-cli (pip install huggingface-cli)")
    else:
        print("  ✅ HuggingFace CLI found")
    
    return len(missing) == 0, missing


def check_existing_datasets(benchmark_dir: Path, include_examples: bool) -> Tuple[bool, bool]:
    """
    Check if datasets already exist in the benchmark directory.
    
    Returns:
        Tuple of (public_set_exists, examples_exist)
    """
    public_set_exists = False
    examples_exist = False
    
    if not benchmark_dir.exists():
        return False, False
    
    # Check for public set folders
    public_folders = list(benchmark_dir.glob("public_*"))
    if len(public_folders) >= 3:  # At least a few projects present
        public_set_exists = True
        
        # Check if any of them have AI deliverables
        for folder in public_folders[:3]:  # Check first 3
            ai_deliverable_dir = folder / "ai_deliverable"
            if ai_deliverable_dir.exists() and list(ai_deliverable_dir.iterdir()):
                examples_exist = True
                break
    
    return public_set_exists, examples_exist


def clean_repo():
    """Clean the repository back to initial state."""
    print_header("🧹 Cleaning Repository")
    
    items_to_clean = [
        (SCRIPT_DIR / "benchmarks", "Benchmark datasets"),
        (EVAL_PLATFORM_DIR / "data", "Evaluation data"),
        (EVAL_PLATFORM_DIR / ".env", "Environment configuration"),
        (EVAL_PLATFORM_DIR / "node_modules", "Node modules"),
        (EVAL_PLATFORM_DIR / "dist", "Frontend build"),
        (EVAL_PLATFORM_DIR / "dist-server", "Backend build"),
        (SCRIPT_DIR / ".rli_datasets_temp", "Temporary download cache"),
    ]
    
    cleaned_count = 0
    
    for path, description in items_to_clean:
        if path.exists():
            try:
                if path.is_file():
                    path.unlink()
                    print(f"  ✅ Deleted {description}: {path.name}")
                else:
                    shutil.rmtree(path)
                    print(f"  ✅ Deleted {description}: {path.name}/")
                cleaned_count += 1
            except Exception as e:
                print(f"  ⚠️  Could not delete {description}: {e}")
        else:
            print(f"  ⏭️  {description} not found (already clean)")
    
    if cleaned_count > 0:
        print(f"\n✅ Repository cleaned! Removed {cleaned_count} item(s)")
    else:
        print("\n✅ Repository is already clean")
    
    print("\nYou can now run setup.py again for a fresh installation.")


def authenticate_huggingface() -> bool:
    """Authenticate with HuggingFace."""
    print_step(2, 10, "Authenticating with HuggingFace...")
    
    # Check if already logged in
    try:
        api = HfApi()
        user = api.whoami()
        print(f"  ✅ Already authenticated as: {user['name']}")
        return True
    except Exception:
        pass
    
    print("  Please login to HuggingFace (you need access to cais organization)")
    print("  Running: huggingface-cli login")
    
    result = run_command(["huggingface-cli", "login"], check=False)
    if result and result.returncode == 0:
        print("  ✅ Authenticated successfully")
        return True
    else:
        print("  ❌ Authentication failed")
        return False


def download_public_set() -> Optional[Path]:
    """Download the RLI public set from HuggingFace."""
    print_step(3, 10, "Downloading RLI public set...")
    
    temp_dir = SCRIPT_DIR / ".rli_datasets_temp" / "public_set"
    temp_dir.parent.mkdir(exist_ok=True)
    
    print("  📦 Downloading cais/rli-public-set (10 tasks with human deliverables)")
    
    try:
        path = snapshot_download(
            repo_id="cais/rli-public-set",
            repo_type="dataset",
            local_dir=temp_dir,
            local_dir_use_symlinks=False,
        )
        print(f"  ✅ Downloaded to {temp_dir}")
        return Path(path)
    except Exception as e:
        print(f"  ❌ Download failed: {e}")
        if "401" in str(e) or "403" in str(e):
            print("\n  ⚠️  Authentication error. Please ensure:")
            print("     1. You have access to the cais organization datasets")
            print("     2. You're properly authenticated with HuggingFace")
        return None


def download_example_deliverables() -> Optional[Path]:
    """Download example AI deliverables from HuggingFace."""
    print_step(4, 10, "Downloading example AI deliverables...")
    
    temp_dir = SCRIPT_DIR / ".rli_datasets_temp" / "example_deliverables"
    
    print("  📦 Downloading cais/rli-example-deliverables")
    
    try:
        path = snapshot_download(
            repo_id="cais/rli-example-deliverables",
            repo_type="dataset",
            local_dir=temp_dir,
            local_dir_use_symlinks=False,
        )
        print(f"  ✅ Downloaded to {temp_dir}")
        return Path(path)
    except Exception as e:
        print(f"  ❌ Download failed: {e}")
        return None


def merge_datasets(public_set_dir: Path, example_deliverables_dir: Optional[Path], target_dir: Path) -> bool:
    """Merge datasets into the benchmark directory."""
    step = 5 if example_deliverables_dir else 4
    print_step(step, 10, "Merging datasets into benchmark directory...")
    
    # Create target directory
    target_dir.mkdir(parents=True, exist_ok=True)
    
    # Get list of project folders
    project_folders = sorted([d for d in public_set_dir.iterdir() if d.is_dir() and d.name.startswith("public_")])
    
    if not project_folders:
        print("  ❌ No project folders found in public set")
        return False
    
    print(f"  📋 Found {len(project_folders)} tasks to process")
    
    for project_folder in project_folders:
        project_id = project_folder.name
        target_project = target_dir / project_id
        
        # Copy public set files
        if target_project.exists():
            shutil.rmtree(target_project)
        
        shutil.copytree(project_folder, target_project)
        
        # Copy AI deliverables if they exist
        if example_deliverables_dir:
            source_ai_deliverable = example_deliverables_dir / project_id / "ai_deliverable"
            target_ai_deliverable = target_project / "ai_deliverable"
            
            if source_ai_deliverable.exists():
                shutil.copytree(source_ai_deliverable, target_ai_deliverable)
                ai_models = [d.name for d in target_ai_deliverable.iterdir() if d.is_dir()]
                print(f"  ✅ {project_id}: human + project + AI ({', '.join(ai_models)})")
            else:
                print(f"  ✅ {project_id}: human + project")
        else:
            print(f"  ✅ {project_id}: human + project")
    
    return True


def install_npm_dependencies() -> bool:
    """Install npm dependencies."""
    print_step(6, 10, "Installing npm dependencies...")
    
    print("  Running: npm install --legacy-peer-deps")
    print("  (This may take a few minutes...)")
    
    result = run_command(
        ["npm", "install", "--legacy-peer-deps"],
        cwd=EVAL_PLATFORM_DIR,
        check=False
    )
    
    if result and result.returncode == 0:
        print("  ✅ Dependencies installed")
        return True
    else:
        print("  ❌ Failed to install dependencies")
        return False


def build_project() -> bool:
    """Build the TypeScript project."""
    print_step(7, 11, "Building project...")
    
    print("  Running: npm run build")
    print("  (Compiling TypeScript and building frontend...)")
    
    result = run_command(
        ["npm", "run", "build"],
        cwd=EVAL_PLATFORM_DIR,
        check=False
    )
    
    if result and result.returncode == 0:
        print("  ✅ Project built successfully")
        return True
    else:
        print("  ❌ Failed to build project")
        return False


def configure_environment(benchmark_dir: Path, mode: str = "local", s3_config: dict = None) -> bool:
    """Configure environment variables."""
    print_step(8, 11, "Configuring environment...")
    
    # Generate JWT secret
    jwt_secret = secrets.token_urlsafe(32)
    print("  ✅ Generated JWT secret")
    
    # Get admin password
    admin_password = input("\n  Enter admin password (or press Enter for random): ").strip()
    if not admin_password:
        admin_password = secrets.token_urlsafe(16)
        print(f"  ℹ️  Generated random password: {admin_password}")
        print("  ⚠️  SAVE THIS PASSWORD - you'll need it to access the admin dashboard")
    
    # Autodesk configuration
    print("\n  Autodesk Forge Setup (for 3D file viewing):")
    print("  Get credentials at: https://aps.autodesk.com/myapps")
    has_autodesk = input("  Do you have Autodesk credentials? (y/n): ").strip().lower() == 'y'
    
    autodesk_config = {}
    if has_autodesk:
        autodesk_config['client_id'] = input("  Autodesk Client ID: ").strip()
        autodesk_config['client_secret'] = input("  Autodesk Client Secret: ").strip()
        autodesk_config['bucket'] = input("  Autodesk Bucket name (or press Enter for 'rli-models'): ").strip() or "rli-models"
        autodesk_config['callback'] = input("  Callback URL (or press Enter for 'http://localhost:5001'): ").strip() or "http://localhost:5001"
        print("  ✅ Autodesk configured")
    else:
        print("  ⚠️  Skipping Autodesk setup (3D files won't display properly)")
        print("      You can add credentials later by editing .env file")
    
    # Create .env file
    env_content = f"""# RLI Evaluation Platform Configuration
# Generated by setup.py

# Storage Mode
STORAGE_MODE={mode}

# Benchmark Directory (where evaluation datasets are stored)
BENCHMARK_DIR={benchmark_dir.absolute()}

# Server Configuration
PORT=5001

# Authentication
ADMIN_PASSWORD={admin_password}
JWT_SECRET={jwt_secret}
"""
    
    # Add S3 configuration if provided
    if mode == "s3" and s3_config:
        env_content += f"""
# AWS S3 Configuration
AWS_ACCESS_KEY_ID={s3_config.get('access_key', '')}
AWS_SECRET_ACCESS_KEY={s3_config.get('secret_key', '')}
S3_BUCKET_NAME={s3_config.get('bucket', '')}
S3_REGION={s3_config.get('region', 'us-east-1')}
S3_TASKS_PREFIX={s3_config.get('prefix', 'projects/')}
"""
    
    # Add Autodesk configuration if provided
    if autodesk_config:
        env_content += f"""
# Autodesk Forge (for 3D file viewing)
AUTODESK_CLIENT_ID={autodesk_config['client_id']}
AUTODESK_CLIENT_SECRET={autodesk_config['client_secret']}
AUTODESK_BUCKET={autodesk_config['bucket']}
AUTODESK_CALLBACK_URL={autodesk_config['callback']}
"""
    
    # Write .env file
    ENV_FILE.write_text(env_content)
    print(f"\n  ✅ Created .env file at {ENV_FILE}")
    
    return True


def cleanup_temp_files():
    """Clean up temporary download directory."""
    print_step(9, 11, "Cleaning up temporary files...")
    
    temp_dir = SCRIPT_DIR / ".rli_datasets_temp"
    if temp_dir.exists():
        shutil.rmtree(temp_dir)
        print("  ✅ Temporary files removed")
    else:
        print("  ℹ️  No temporary files to clean")


def test_configuration(benchmark_dir: Path) -> bool:
    """Test the configuration."""
    print_step(10, 11, "Testing configuration...")
    
    # Check .env file exists
    if not ENV_FILE.exists():
        print("  ❌ .env file not found")
        return False
    print("  ✅ .env file exists")
    
    # Check benchmark directory has content
    if not benchmark_dir.exists() or not any(benchmark_dir.iterdir()):
        print("  ❌ No tasks found in benchmark directory")
        return False
    
    task_count = len([d for d in benchmark_dir.iterdir() if d.is_dir() and d.name.startswith("public_")])
    print(f"  ✅ Found {task_count} tasks in benchmark directory")
    
    # Check node_modules exists
    node_modules = EVAL_PLATFORM_DIR / "node_modules"
    if not node_modules.exists():
        print("  ❌ node_modules not found")
        return False
    print("  ✅ npm dependencies installed")
    
    return True


def print_next_steps(benchmark_dir: Path, mode: str):
    """Print next steps for the user."""
    print_step(11, 11, "Setup complete! 🎉")
    
    print("\n" + "="*60)
    print("  NEXT STEPS")
    print("="*60)
    
    print("\n1. Start the backend server:")
    print(f"   cd {EVAL_PLATFORM_DIR}")
    print("   npm run server")
    
    print("\n2. In another terminal, start the frontend:")
    print(f"   cd {EVAL_PLATFORM_DIR}")
    print("   npm run dev")
    
    print("\n3. Open your browser:")
    print("   http://localhost:5173")
    
    print("\n4. Login with your admin password and generate comparisons")
    
    if mode == "local":
        print("\n📁 Your benchmark datasets are located at:")
        print(f"   {benchmark_dir.absolute()}")
    
    print("\n📖 For more information, see the README.md")
    print("="*60 + "\n")


def setup_s3_mode() -> dict:
    """Prompt for S3 configuration."""
    print("\n🪣 AWS S3 Configuration")
    print("="*60)
    
    config = {
        'access_key': input("AWS Access Key ID: ").strip(),
        'secret_key': input("AWS Secret Access Key: ").strip(),
        'bucket': input("S3 Bucket Name: ").strip(),
        'region': input("S3 Region (default: us-east-1): ").strip() or "us-east-1",
        'prefix': input("S3 Projects Prefix (default: projects/): ").strip() or "projects/"
    }
    
    return config


def setup_flyio():
    """Guide through Fly.io deployment."""
    print("\n🚀 Fly.io Deployment")
    print("="*60)
    
    if not check_command("fly"):
        print("❌ Fly CLI not found. Please install it first:")
        print("   curl -L https://fly.io/install.sh | sh")
        return False
    
    print("✅ Fly CLI found")
    print("\nStarting Fly.io deployment...")
    print("This will guide you through the deployment process.\n")
    
    # Launch app
    print("Step 1: Launching Fly.io app...")
    result = run_command(["fly", "launch"], cwd=SCRIPT_DIR, check=False)
    
    if not result or result.returncode != 0:
        print("❌ Fly.io launch failed")
        return False
    
    # Set secrets
    print("\nStep 2: Setting secrets...")
    
    # Read .env file
    if not ENV_FILE.exists():
        print("❌ .env file not found. Run setup without --deploy-flyio first")
        return False
    
    env_vars = {}
    for line in ENV_FILE.read_text().split('\n'):
        if '=' in line and not line.startswith('#'):
            key, value = line.split('=', 1)
            env_vars[key.strip()] = value.strip()
    
    # Set secrets
    secrets_to_set = ['ADMIN_PASSWORD', 'JWT_SECRET', 'STORAGE_MODE']
    if 'AWS_ACCESS_KEY_ID' in env_vars:
        secrets_to_set.extend(['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'S3_BUCKET_NAME', 'S3_REGION', 'S3_TASKS_PREFIX'])
    if 'AUTODESK_CLIENT_ID' in env_vars:
        secrets_to_set.extend(['AUTODESK_CLIENT_ID', 'AUTODESK_CLIENT_SECRET', 'AUTODESK_BUCKET', 'AUTODESK_CALLBACK_URL'])
    
    for secret in secrets_to_set:
        if secret in env_vars:
            run_command(["fly", "secrets", "set", f"{secret}={env_vars[secret]}"], check=False)
    
    print("✅ Secrets configured")
    
    # Deploy
    print("\nStep 3: Deploying...")
    result = run_command(["fly", "deploy"], cwd=SCRIPT_DIR, check=False)
    
    if result and result.returncode == 0:
        print("\n✅ Deployment complete!")
        print("Run 'fly open' to view your app")
        return True
    else:
        print("\n❌ Deployment failed")
        return False


def main():
    parser = argparse.ArgumentParser(
        description="Setup script for RLI Evaluation Platform",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python setup.py                              # Local mode with example deliverables
  python setup.py --no-examples                # Local mode without example deliverables
  python setup.py --benchmark-dir ./my_data    # Custom benchmark directory
  python setup.py --s3                         # S3 mode setup
  python setup.py --deploy-flyio               # Deploy to Fly.io after setup
        """
    )
    
    parser.add_argument(
        "--benchmark-dir",
        type=str,
        help=f"Directory to store benchmark datasets (default: {DEFAULT_BENCHMARK_DIR})"
    )
    
    parser.add_argument(
        "--no-examples",
        action="store_true",
        help="Skip downloading example AI deliverables"
    )
    
    parser.add_argument(
        "--s3",
        action="store_true",
        help="Configure for S3 storage mode"
    )
    
    parser.add_argument(
        "--deploy-flyio",
        action="store_true",
        help="Deploy to Fly.io after setup"
    )
    
    parser.add_argument(
        "--clean",
        action="store_true",
        help="Clean repository to initial state (deletes all data and configuration)"
    )
    
    args = parser.parse_args()
    
    # Handle clean command
    if args.clean:
        clean_repo()
        sys.exit(0)
    
    # Determine benchmark directory
    benchmark_dir = Path(args.benchmark_dir) if args.benchmark_dir else DEFAULT_BENCHMARK_DIR
    
    # Print header
    print_header("🚀 RLI Evaluation Platform Setup")
    print(f"Benchmark directory: {benchmark_dir.absolute()}\n")
    
    # Check if datasets already exist
    public_exists, examples_exist = check_existing_datasets(benchmark_dir, not args.no_examples)
    skip_download = False
    
    if public_exists:
        print("✅ Datasets already found in benchmark directory")
        if examples_exist:
            print("   - Public set: ✅")
            print("   - Example AI deliverables: ✅")
        else:
            print("   - Public set: ✅")
            print("   - Example AI deliverables: ❌")
        
        response = input("\nRedownload and merge datasets? (yes/no) [no]: ").strip().lower()
        if response not in ['yes', 'y']:
            skip_download = True
            print("⏭️  Skipping dataset download\n")
    
    # Check dependencies
    deps_ok, missing = check_dependencies()
    if not deps_ok:
        print("\n❌ Missing dependencies:")
        for dep in missing:
            print(f"   - {dep}")
        print("\nPlease install missing dependencies and try again.")
        sys.exit(1)
    
    # Download datasets (if needed)
    public_set_path = None
    example_deliverables_path = None
    
    if not skip_download:
        # Authenticate with HuggingFace
        if not authenticate_huggingface():
            print("\n❌ Setup failed: Could not authenticate with HuggingFace")
            sys.exit(1)
        
        # Download public set
        public_set_path = download_public_set()
        if not public_set_path:
            print("\n❌ Setup failed: Could not download public set")
            sys.exit(1)
        
        # Download example deliverables (unless --no-examples)
        if not args.no_examples:
            example_deliverables_path = download_example_deliverables()
            if not example_deliverables_path:
                print("\n⚠️  Failed to download example deliverables")
                response = input("Continue without example deliverables? (y/n): ").strip().lower()
                if response != 'y':
                    sys.exit(1)
        else:
            print_step(4, 10, "Skipping example AI deliverables (--no-examples)")
        
        # Merge datasets
        if not merge_datasets(public_set_path, example_deliverables_path, benchmark_dir):
            print("\n❌ Setup failed: Could not merge datasets")
            sys.exit(1)
    
    # Install npm dependencies
    if not install_npm_dependencies():
        print("\n❌ Setup failed: Could not install npm dependencies")
        sys.exit(1)
    
    # Build project
    if not build_project():
        print("\n❌ Setup failed: Could not build project")
        sys.exit(1)
    
    # Configure environment
    mode = "s3" if args.s3 else "local"
    s3_config = setup_s3_mode() if args.s3 else None
    
    if not configure_environment(benchmark_dir=benchmark_dir, mode=mode, s3_config=s3_config):
        print("\n❌ Setup failed: Could not configure environment")
        sys.exit(1)
    
    # Cleanup temp files
    cleanup_temp_files()
    
    # Test configuration
    if not test_configuration(benchmark_dir):
        print("\n⚠️  Configuration test failed, but setup may still work")
    
    # Deploy to Fly.io if requested
    if args.deploy_flyio:
        if not setup_flyio():
            print("\n⚠️  Fly.io deployment failed, but local setup is complete")
    
    # Print next steps
    print_next_steps(benchmark_dir, mode)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n\n❌ Setup cancelled by user")
        sys.exit(1)
    except Exception as e:
        print(f"\n❌ Setup failed with error: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)

