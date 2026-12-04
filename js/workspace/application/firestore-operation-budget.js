// Pure planning arithmetic, not a Firestore adapter or authorization mechanism.
// Counts MUST come from reviewed concrete rules. Do not assume cache hits.
export const RULE_CALL_LIMITS=Object.freeze({perOperation:10,perAtomicRequest:20});
const count=n=>Number.isSafeInteger(n)&&n>=0;
export function assessFirestoreRuleBudget({operations,atomic=true}){
  if(typeof atomic!=="boolean"||!Array.isArray(operations)||!operations.length||(!atomic&&operations.length!==1)||operations.length>500)throw new TypeError("Plan de operaciones inválido.");
  const rows=operations.map((op,index)=>{
    if(!op||typeof op.kind!=="string"||!op.kind.trim()||op.kind.length>80||!count(op.get)||!count(op.exists)||!count(op.getAfter))throw new TypeError("Presupuesto incompleto; no asumir cero llamadas.");
    const calls=op.get+op.exists+op.getAfter;
    if(!count(calls))throw new RangeError("Presupuesto excedido.");
    return Object.freeze({index,kind:op.kind,calls,withinOperation:calls<=RULE_CALL_LIMITS.perOperation});
  });
  const total=rows.reduce((sum,r)=>sum+r.calls,0);
  if(!count(total))throw new RangeError("Presupuesto excedido.");
  const limit=atomic?RULE_CALL_LIMITS.perAtomicRequest:RULE_CALL_LIMITS.perOperation;
  return Object.freeze({operations:Object.freeze(rows),total,limit,remaining:limit-total,withinDocumentedLimits:total<=limit&&rows.every(r=>r.withinOperation),measured:false,authorized:false});
}
// Illustrative maximum additional identical operations after reserving calls
// for root/container/checkpoints. Never split an atomic mutation to fit.
export function remainingRuleOperations({fixedOperations,callsPerOperation,requestedMax=16}){
  if(!Array.isArray(fixedOperations)||fixedOperations.length>500||!count(callsPerOperation)||callsPerOperation===0||!count(requestedMax)||requestedMax>500)throw new TypeError("Reserva inválida.");
  const fixed=fixedOperations.length?assessFirestoreRuleBudget({operations:fixedOperations}):null;
  if((fixed&&!fixed.withinDocumentedLimits)||callsPerOperation>RULE_CALL_LIMITS.perOperation)return 0;
  return Math.min(requestedMax,Math.floor((RULE_CALL_LIMITS.perAtomicRequest-(fixed?.total??0))/callsPerOperation));
}
