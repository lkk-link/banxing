const {createHash}=require('node:crypto');
const KINDS=['paper','update','podcast','video','story','other'];
function kind(article,source={}){
 let host='';try{host=new URL(article.url).hostname;}catch{}
 if(article.classic||/(^|\.)(arxiv\.org|openreview\.net|aclanthology\.org)$/.test(host))return 'paper';
 if(KINDS.includes(article.kind))return article.kind;
 if(['podcast','video'].includes(source.kind))return source.kind;
 if(/访谈|专访|人物|创业故事|创始人故事|\b(interview|profile of|founder story)\b/i.test(article.title||''))return 'story';
 if(KINDS.includes(source.kind))return source.kind;
 if(/论文/.test(article.category||''))return 'paper';
 return /动态|科技|行业|新闻/.test(article.category||'')?'update':'other';
}
function language(article){return /[\u3400-\u9fff].*[\u3400-\u9fff]/.test(article.title||'')||((article.summary||'').match(/[\u3400-\u9fff]/g)||[]).length>=12?'zh':'en';}
function fingerprint(article){return createHash('sha256').update(JSON.stringify([article.title,article.summary])).digest('hex');}
function translation(article){return article.chinese?.version===require('./translation-text.cjs').VERSION&&article.chinese?.fingerprint===fingerprint(article)?article.chinese:null;}
module.exports={kind,language,fingerprint,translation};
