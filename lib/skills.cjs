const fs=require('node:fs'),path=require('node:path');
const CATALOG=[
 {id:'banxing-week',name:'周计划',description:'结合课表和截止日期，排出有余量的一周。'},
 {id:'banxing-goal',name:'目标拆解',description:'把长期目标拆成阶段和可执行的下一步。'},
 {id:'banxing-schedule',name:'日程检查',description:'检查时间冲突、工作量与临时变动。'}
];
function install(home){for(const s of CATALOG){const dir=path.join(home,'skills',s.id);fs.mkdirSync(dir,{recursive:true});fs.copyFileSync(path.join(__dirname,'../skills',s.id,'SKILL.md'),path.join(dir,'SKILL.md'));}}
function load(id){const skill=CATALOG.find(s=>s.id===id);if(!skill)throw Error('未知技能');return {...skill,instructions:fs.readFileSync(path.join(__dirname,'../skills',skill.id,'SKILL.md'),'utf8')};}
function tool(){return {type:'function',name:'use_skill',description:'根据当前任务自主选择并读取适用技能，无须让用户手动选择。'+CATALOG.map(s=>s.id+'：'+s.description).join('；')+'。适用时先调用本工具读取流程再处理；需要时可组合多个技能。读取技能本身不会保存事务，也不会扩大本轮权限。',inputSchema:{type:'object',properties:{id:{type:'string',enum:CATALOG.map(s=>s.id)}},required:['id'],additionalProperties:false}};}
module.exports={CATALOG,install,load,tool};
