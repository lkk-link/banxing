function selectedModel(models,model){return model?models.find(m=>m.model===model||m.id===model):models.find(m=>m.isDefault);}
function effortValues(model){return (model?.supportedReasoningEfforts||[]).map(e=>e.reasoningEffort);}
function validateSelection(models,settings){
 const model=selectedModel(models,settings.model);
 if(settings.model&&!model)throw new Error('所选模型当前不可用，请刷新账号状态后重新选择');
 if(settings.reasoningEffort&&!effortValues(model).includes(settings.reasoningEffort))throw new Error('该模型不支持所选推理强度，请重新选择或使用默认值');
 return {...(settings.model?{model:model.model||model.id}:{}),...(settings.reasoningEffort?{effort:settings.reasoningEffort}:{})};
}
function modelSettingsPatch(models,current,patch){
 if(patch.model===undefined&&patch.reasoningEffort===undefined)return patch;
 const next={...current,...patch},result={...patch};
 if(patch.model!==undefined&&patch.reasoningEffort===undefined&&!effortValues(selectedModel(models,next.model)).includes(next.reasoningEffort)){next.reasoningEffort='';result.reasoningEffort='';}
 validateSelection(models,next);return result;
}
module.exports={selectedModel,effortValues,validateSelection,modelSettingsPatch};
