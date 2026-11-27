module.exports=[
{id:'classic-transformer',title:'Transformer：Attention Is All You Need',url:'https://arxiv.org/abs/1706.03762',summary:'经典论文导读：作者提出主要依靠注意力机制的 Transformer 架构，并在机器翻译任务中验证。适合从“词之间如何交换信息”入手，理解现代语言模型的一项基础。这里是导读，不是全文阅读结论。',publishedAt:'2017-06-12T17:57:34Z'},
{id:'classic-resnet',title:'ResNet：Deep Residual Learning for Image Recognition',url:'https://arxiv.org/abs/1512.03385',summary:'经典论文导读：网络更深并不自动更容易训练。论文通过残差学习重新组织网络层，使更深的网络更容易优化。可先理解“学习输入与目标之间的差值”，再读实验。',publishedAt:'2015-12-10T19:51:55Z'},
{id:'classic-rag',title:'RAG：Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks',url:'https://arxiv.org/abs/2005.11401',summary:'经典论文导读：把信息检索与文本生成结合，让模型生成时参考外部材料。可以用它区分“模型参数里记住的知识”和“本次查到的资料”，也能思考私人助手为什么需要检索。',publishedAt:'2020-05-22T00:00:00Z'},
{id:'classic-rt2',title:'RT-2：从视觉与语言到机器人动作',url:'https://arxiv.org/abs/2307.15818',summary:'领域代表论文导读：研究把网络视觉语言知识与机器人训练数据结合，用视觉—语言—动作模型控制机器人。适合思考“会描述物体”和“能可靠操作物体”之间还有哪些差距。',publishedAt:'2023-07-28T00:00:00Z'}
].map(x=>({...x,sourceId:'classics',source:'经典 / 代表性原论文',category:'论文 · AI · 科研',classic:true,fetchedAt:null,saved:false,read:false,hidden:false}));
