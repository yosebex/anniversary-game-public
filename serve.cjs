const path = require('node:path');
try {
  process.loadEnvFile(path.join(__dirname, '.env'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
require('./server/local.cjs')({sampleResults:process.argv.includes('--sample-results')}).catch(error=>{console.error(error.message);process.exitCode=1;});
