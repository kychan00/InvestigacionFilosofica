// Opt-in caller opens this database only after consent and session verification.
// Same-origin isolation is NOT encryption or a browser-account security boundary.
const DB="investigacion-filosofica-workspace-draft-journal-v1",STORE="accounts";
export function openIndexedDraftJournalPort({indexedDB=globalThis.indexedDB}={}){
  return new Promise((resolve,reject)=>{
    if(!indexedDB?.open){reject(new Error("IndexedDB no disponible."));return;}
    let request,abandoned=false;
    try{request=indexedDB.open(DB,1);}catch(error){reject(error);return;}
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE);};
    request.onerror=()=>reject(request.error??new Error("No se pudo abrir el registro local."));
    request.onblocked=()=>{abandoned=true;reject(new Error("Registro local bloqueado por otra pestaña."));};
    request.onsuccess=()=>{
      const db=request.result;
      if(abandoned){db.close();return;}
      let closed=false;
      function close(){closed=true;db.close();}
      db.onversionchange=close;
      function transact(uid,decide){
        return new Promise((ok,no)=>{
          if(closed){no(new Error("Registro local cerrado."));return;}
          let tx,result,problem;
          try{tx=db.transaction(STORE,"readwrite");}catch(error){no(error);return;}
          tx.oncomplete=()=>ok(result);
          tx.onabort=()=>no(problem??tx.error??new Error("Transacción local abortada."));
          tx.onerror=()=>{/* onabort is the terminal failure; never resolve on request success. */};
          const store=tx.objectStore(STORE),get=store.get(uid);
          get.onsuccess=()=>{
            try{
              const previous=get.result===undefined?null:get.result;
              const change=decide(previous);
              if(!change||!(change.next===null||typeof change.next==="string"))throw new Error("Cambio local inválido.");
              result=change.result;
              if(change.next!==previous){
                if(change.next===null)store.delete(uid);else store.put(change.next,uid);
              }
            }catch(error){problem=error;tx.abort();}
          };
        });
      }
      resolve(Object.freeze({transact,close}));
    };
  });
}
