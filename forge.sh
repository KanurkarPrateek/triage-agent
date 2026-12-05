#!/bin/sh
# Runs the project's Forge CLI on Node 24 (the CLI refuses Node 25).
cd "$(dirname "$0")" && exec npx -y -p node@24 node node_modules/@forge/cli/out/bin/cli.js "$@"
