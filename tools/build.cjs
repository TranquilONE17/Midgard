// Produce a no-install edition from the same files used by index.html.
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8').replace(/\r\n/g,'\n');
const name='Midgard-Island-Studio-0.5.0-rc.1.html';
const html=read('index.html')
  .replace('<link rel="stylesheet" href="studio.css">',()=>'<style>\n'+read('studio.css')+'\n</style>')
  .replace('<link rel="stylesheet" href="src/director.css">',()=>'<style>\n'+read('src/director.css')+'\n</style>')
  .replace(/<script src="(src\/[a-z]+\.js)"><\/script>/g,(_,file)=>'<script>\n'+read(file)+'\n</script>');
if(/<script src|rel="stylesheet"/.test(html))throw Error('External file reference in build');
fs.mkdirSync(path.join(root,'dist'),{recursive:true});
fs.writeFileSync(path.join(root,'dist',name),html);
console.log('Built dist/'+name);
