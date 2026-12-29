set shell := ["bash", "-euo", "pipefail", "-c"]

state_dir := env_var_or_default("PREVIEWS_STATE_DIR", env_var("HOME") + "/.local/state/better-atlas-previews")

default:
    @just --list

# Run one capture pass (new/changed pages only, then publish if changed)
previews-run:
    node scripts/previews.ts run

# Start the background worker loop (captures on an interval)
previews-start:
    node scripts/previews.ts start

# Stop the background worker now
previews-stop:
    node scripts/previews.ts stop

# Pause captures without stopping the process
previews-pause:
    node scripts/previews.ts pause

# Resume captures after a pause
previews-resume:
    node scripts/previews.ts resume

# Show worker state, preview count and last run
previews-status:
    node scripts/previews.ts status

# Follow the worker log
previews-logs:
    tail -n 100 -f "{{state_dir}}/worker.log"

# Run a raw worker command (run|loop|start|stop|status|pause|resume)
previews *args:
    node scripts/previews.ts {{args}}

# Manage local previews data and your bookmarks (Blood CLI)
data *args:
    cd tools/better-atlas-data && blood run atlas_data.main -- {{args}}
