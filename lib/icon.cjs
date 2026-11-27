const fs=require('node:fs'),path=require('node:path');
function png(){return fs.readFileSync(path.join(__dirname,'../ui/brand.png'));}
module.exports={png};
