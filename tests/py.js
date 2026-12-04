/* npm run unit and friends: runs a script with the test virtual environment's Python. Usage: node py.js script.py [args] */
'use strict';
const {spawnSync}=require('child_process'),E=require('./testenv');
const r=spawnSync(E.PY,process.argv.slice(2),{stdio:'inherit',env:E.childEnv(),cwd:E.HERE});
process.exit(r.status===null?1:r.status);
