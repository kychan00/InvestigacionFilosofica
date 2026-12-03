export function populateFixture(model){
 const scope=model.scope;
 const inserts=[
 ["p","paragraph",{semanticRole:"reflection",content:[{text:""},{text:"Fenomenología 🙂\n",marks:[{type:"italic"},{type:"bold"}]},{text:"e\u0301",marks:[{type:"link",href:"https://example.invalid"}]},{text:" H",marks:[{type:"underline"}]},{text:"2",marks:[{type:"subscript"}]},{text:" O",marks:[{type:"strike"}]},{text:"2",marks:[{type:"superscript"}]},{text:" x",marks:[{type:"code"}]}]}],
 ["h","heading",{level:3,content:[]}],
 ["l","list",{kind:"ordered",items:[{content:[{text:"Primero"}],children:[{content:[{text:"Subnivel",marks:[{type:"bold"}]}],children:[{content:[]}]}]},{content:[],children:[]}]}],
 ["q","quoteText",{content:[{text:"Cita informal ficticia"}],attribution:"Sin autor real"}],
 ["d","divider",{}],["t","todo",{checked:true,content:[{text:"Leer"}]}],
 ["pr","pageRef",{ref:{kind:"page",...scope,id:"another-page"}}],
 ["wr","workRef",{ref:{kind:"workLibrary",scopeKind:"library",id:"fake-work"}}],
 ["nr","noteRef",{ref:{kind:"note",...scope,id:"fake-note"}}],
 ["cr","citationRef",{literal:"Cita ficticia inmutable.",sourceRef:{kind:"workLibrary",scopeKind:"library",id:"fake-work"},edition:{title:"Edición ficticia"},locator:{kind:"page",value:"7"},noteRef:{kind:"note",...scope,id:"fake-note"},noteRevision:2}]
 ];
 for(const [id,type,payload] of inserts)model.insert({id,type,payload});
 return model;
}
