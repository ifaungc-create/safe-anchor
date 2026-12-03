const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage();const svg=require('fs').readFileSync(process.argv[2],'utf8');
for(const s of [180,192,512]){await p.setViewportSize({width:s,height:s});await p.setContent(`<html><body style="margin:0">${svg.replace('<svg ','<svg width="'+s+'" height="'+s+'" ')}</body></html>`);await p.screenshot({path:process.argv[3]+'/icon-'+s+'.png'});}
await b.close()})()
