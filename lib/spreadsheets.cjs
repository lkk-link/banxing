const fs=require('node:fs');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');

function extract(file,ext){
 const XLSX=require('xlsx'),data=fs.readFileSync(file);
 if(!(data[0]===0x50&&data[1]===0x4b)&&!(ext==='xls'&&data.subarray(0,8).equals(Buffer.from('d0cf11e0a1b11ae1','hex'))))throw Error('表格格式无效，请用 Excel 重新另存为 XLSX 后导入');
 const book=XLSX.read(data,{type:'buffer',cellFormula:true,cellNF:true,sheetStubs:true,sheetRows:50001});
 if(book.SheetNames.length>100)throw Error('工作表超过 100 张，请拆分后导入');
 const parts=['Excel 表格。各行保留原单元格地址；合并区域的值位于左上角。公式不执行，缓存结果可能尚未更新。'];let chars=parts[0].length,cells=0;
 const push=text=>{chars+=text.length+1;if(chars>2000000)throw Error('表格正文超过 200 万字，请拆分后导入');parts.push(text);};
 book.SheetNames.forEach((name,index)=>{
  const sheet=book.Sheets[name],range=sheet['!fullref']||sheet['!ref'];
  if(range&&XLSX.utils.decode_range(range).e.r>=50000)throw Error('工作表超过 50000 行，请拆分后导入');
  push('\n[工作表 '+JSON.stringify(name)+(book.Workbook?.Sheets?.[index]?.Hidden?' · 隐藏':'')+']');
  const addresses=Object.keys(sheet).filter(k=>/^[A-Z]+[1-9]\d*$/.test(k)&&((sheet[k].v!==undefined&&sheet[k].t!=='z')||sheet[k].f));
  cells+=addresses.length;if(cells>100000)throw Error('表格超过 10 万个非空单元格，请拆分后导入');
  addresses.sort((a,b)=>{const x=XLSX.utils.decode_cell(a),y=XLSX.utils.decode_cell(b);return x.r-y.r||x.c-y.c;});
  let row=-1,line=[];
  for(const address of addresses){
   const cell=sheet[address],r=XLSX.utils.decode_cell(address).r;
   if(r!==row){if(line.length)push(line.join(' | '));line=[];row=r;}
   const value=cell.v===undefined||cell.t==='z'?null:XLSX.utils.format_cell(cell);
   line.push(address+': '+(cell.f?'公式 '+JSON.stringify('='+cell.f)+'；'+(value===null?'无缓存结果':'缓存值 '+JSON.stringify(value)):JSON.stringify(value)));
  }
  if(line.length)push(line.join(' | '));else if(!addresses.length)push('（空工作表）');
  const merges=sheet['!merges']||[];if(merges.length>10000)throw Error('合并区域过多，请拆分表格');
  if(merges.length)push('合并区域：'+merges.map(r=>XLSX.utils.encode_range(r)).join('、'));
 });
 return parts.join('\n');
}

// Parse off the Electron main thread so a large or damaged workbook cannot freeze the UI.
function readSpreadsheet(file,ext){return new Promise((resolve,reject)=>{
 const worker=new Worker(__filename,{workerData:{file,ext},resourceLimits:{maxOldGenerationSizeMb:256}});
 let settled=false;
 const finish=(error,text)=>{if(settled)return;settled=true;clearTimeout(timer);worker.terminate().catch(()=>{});error?reject(error):resolve(text);};
 const timer=setTimeout(()=>finish(Error('读取表格超时，请拆分或重新另存后导入')),30000);
 worker.once('message',result=>finish(result.error?Error(result.error):null,result.text));
 worker.once('error',()=>finish(Error('表格解析失败或占用内存过大，请拆分或重新另存后导入')));
 worker.once('exit',()=>{if(!settled)finish(Error('表格读取意外中止，请重新导入'));});
 });}
if(!isMainThread){try{parentPort.postMessage({text:extract(workerData.file,workerData.ext)});}catch(e){parentPort.postMessage({error:e.message});}}
module.exports={readSpreadsheet};
