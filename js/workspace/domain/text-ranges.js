// Canonical text-segment operations. Offsets use UTF-16, as native selections do.
export const segmentText=segments=>segments.map(s=>s.text).join("");
export const hasMarks=segments=>segments.some(s=>s.marks?.length);
const key=marks=>JSON.stringify((marks??[]).map(m=>m.type==="link"?{type:m.type,href:m.href}:{type:m.type}).sort((a,b)=>a.type.localeCompare(b.type)));
function range(text,start,end){
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>text.length)throw new RangeError("Selección inválida.");
  for(const i of [start,end])if(i>0&&i<text.length&&/[\uD800-\uDBFF]/.test(text[i-1])&&/[\uDC00-\uDFFF]/.test(text[i]))throw new RangeError("Selección Unicode inválida.");
}
function slice(segments,start,end){
  const out=[];let offset=0;
  for(const s of segments){
    const a=Math.max(0,start-offset),b=Math.min(s.text.length,end-offset);
    if(a<b)out.push({...s,text:s.text.slice(a,b)});
    offset+=s.text.length;
  }
  return out;
}
function compact(segments){
  const out=[];
  for(const s of segments){
    if(!s.text)continue;
    const last=out.at(-1);
    if(last&&key(last.marks)===key(s.marks))last.text+=s.text;
    else out.push({text:s.text,...(s.marks?.length?{marks:s.marks.map(m=>({...m}))}:{})});
  }
  return out;
}
export function toggleTextMark(segments,start,end,mark){
  const text=segmentText(segments);range(text,start,end);
  if(start===end)throw new Error("Seleccione texto para aplicar formato.");
  if(typeof Intl.Segmenter==="function"){
    const boundaries=new Set([0,text.length,...Array.from(new Intl.Segmenter(undefined,{granularity:"grapheme"}).segment(text),s=>s.index)]);
    if(!boundaries.has(start)||!boundaries.has(end))throw new RangeError("Seleccione caracteres completos.");
  }
  if(!mark||!["bold","italic","underline","strike","code","link","subscript","superscript"].includes(mark.type))throw new TypeError("Marca no compatible.");
  const middle=slice(segments,start,end),remove=middle.every(s=>s.marks?.some(m=>m.type===mark.type&&(mark.type!=="link"||m.href===mark.href)));
  const changed=middle.map(s=>{
    const marks=(s.marks??[]).filter(m=>m.type!==mark.type&&(!remove?!(mark.type==="subscript"&&m.type==="superscript"||mark.type==="superscript"&&m.type==="subscript"):true));
    if(!remove)marks.push(mark);
    return {...s,marks};
  });
  return compact([...slice(segments,0,start),...changed,...slice(segments,end,text.length)]);
}
// A native edit must have an identifiable splice. For formatted content never
// guess which occurrence of repeated text changed; require a captured selection.
export function replaceTextSegments(segments,value,hint){
  const old=segmentText(segments);
  if(typeof value!=="string")throw new TypeError("Texto inválido.");
  if(value===old)return segments;
  if(!hasMarks(segments))return value?[{text:value}]:[];
  if(!hint||hint.old!==old)throw new Error("No se pudo identificar la edición del texto con formato. Deshaga el borrador y vuelva a seleccionar.");
  let {start,end}=hint;
  range(old,start,end);
  // A collapsed deletion can extend either side of the original cursor.
  const delta=old.length-value.length;
  if(start===end&&delta>0&&hint.inputType==="deleteContentBackward")start-=delta;
  else if(start===end&&delta>0&&hint.inputType==="deleteContentForward")end+=delta;
  range(old,start,end);
  const suffix=old.slice(end),prefix=old.slice(0,start);
  if(value.length<prefix.length+suffix.length||!value.startsWith(prefix)||!value.endsWith(suffix))throw new Error("Edición con formato no representable. Deshaga el borrador y seleccione un rango explícito.");
  const inserted=value.slice(start,value.length-suffix.length);
  const middle=slice(segments,start,end);
  let marks=[];
  if(inserted&&middle.length){
    const same=middle.every(s=>key(s.marks)===key(middle[0].marks));
    if(!same)throw new Error("La selección mezcla formatos. Edite cada fragmento por separado o elimine primero la selección.");
    marks=middle[0].marks??[];
  }else if(inserted){
    const left=start?slice(segments,start-1,start)[0]:null,right=start<old.length?slice(segments,start,start+1)[0]:null;
    // Only inherit marks inside a run, never at its external boundary.
    if(left&&right&&key(left.marks)===key(right.marks))marks=left.marks??[];
  }
  return compact([...slice(segments,0,start),...(inserted?[{text:inserted,marks}]:[]),...slice(segments,end,old.length)]);
}
