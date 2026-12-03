// Shared experimental schema. No HTML import rules; no external URLs or services.
const attrs=(extra={})=>({blockId:{default:null},...extra});
const block=(extra={})=>({group:"block",content:"text*",whitespace:"pre",attrs:attrs(extra)});
const atom={group:"block",atom:true,selectable:true,attrs:attrs()};
export const nodes={
 doc:{content:"block*"},text:{group:"inline"},
 paragraph:{...block({semanticRole:{default:null}}),toDOM:()=>["p",0]},
 heading:{...block({level:{default:2}}),toDOM:n=>["h"+([1,2,3].includes(n.attrs.level)?n.attrs.level:2),0]},
 quoteText:{...block({attribution:{default:null}}),toDOM:()=>["blockquote",0]},
 todo:{...block({checked:{default:false}}),toDOM:()=>["p",0]},
 list:{group:"block",attrs:attrs({kind:{default:"bullet"}}),content:"listItem*",toDOM:n=>[n.attrs.kind==="ordered"?"ol":"ul",0]},
 listItem:{content:"itemText nestedList?",toDOM:()=>["li",0]},
 itemText:{content:"text*",whitespace:"pre",toDOM:()=>["p",0]},
 nestedList:{content:"listItem*",toDOM:()=>["ul",0]},
 divider:{...atom,toDOM:()=>["hr"]},
 ...Object.fromEntries(["pageRef","workRef","noteRef","citationRef"].map(type=>[type,{...atom,toDOM:()=>["div",{contenteditable:"false"},type]}]))
};
const mark=tag=>({toDOM:()=>[tag,0]});
export const marks={bold:mark("strong"),italic:mark("em"),underline:mark("u"),strike:mark("s"),code:mark("code"),link:{attrs:{href:{default:null}},toDOM:()=>["span",0]},subscript:{...mark("sub"),excludes:"superscript"},superscript:{...mark("sup"),excludes:"subscript"}};
