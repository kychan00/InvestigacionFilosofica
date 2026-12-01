import test from "node:test";
import assert from "node:assert/strict";
import {createHistoricalArchiveReview,historicalWorkCollaboration,summarizeHistoricalCollaborations} from "../src/core/author-historical-attribution.js";
const author={wikidataId:"Q601364",displayName:"Antonio Caso"};
const item=(title,year,authors=[{name:"Antonio Caso"}])=>({title,year,authors});
test("production flags stay accessible but not in analytical aggregates",()=>{
 const works=[item("La persona humana y el Estado totalitario",1941),item("Combining Users and Items Rankings for Group Decision Support",2015,[{name:"Antonio Caso"},{name:"Silvia Rossi"}]),item("New edition of a historical work",2025)];
 const before=JSON.stringify(works);
 const review=createHistoricalArchiveReview(author,works);
 assert.equal(review.reviewCount,1);
 assert.equal(review.decisions.get(works[1]).reason,"production-title-flag");
 assert.deepEqual(review.analysisWorks,[works[0],works[2]]);
 assert.equal(historicalWorkCollaboration(works[1],author,review.decisions.get(works[1])).kind,"unknown");
 assert.equal(JSON.stringify(works),before);
 const modern={displayName:"Antonio Caso",id:"A123"};
 assert.equal(createHistoricalArchiveReview(modern,works).reviewCount,0);
});
test("explicit roles and conflicting identifiers are not original authorship",()=>{
 const works=[item("Translation",1920,[{name:"Antonio Caso",role:"translator"}]),item("Conflict",1930,[{name:"Antonio Caso",wikidataId:"Q1"}]),item("Mixed",1931,[{name:"Antonio Caso",role:"author",contributorRole:"editor"}]),item("Edition",2020,[{name:"Antonio Caso"},{name:"Another person",role:"editor"}])];
 const r=createHistoricalArchiveReview(author,works);
 assert.equal(r.editorialCount,1);assert.equal(r.reviewCount,2);
 assert.equal(r.decisions.get(works[3]).suppressCollaboration,true);
 const counts=summarizeHistoricalCollaborations(author,works,r);
 assert.equal(counts.unknown,4);assert.deepEqual(counts.collaborators,[]);
});
test("contextual Nāgārjuna identification preserves legitimate textual families",()=>{
 const a={displayName:"Nāgārjuna",catalog:"federated"};
 const works=["[ Nagarjuna] Middle Way","SUHṚLLEKHA","Nai Paudh","Khichdi Viplava Dekha Mamne"].map(title=>({title,year:2013,authors:[{name:"Nāgārjuna"}]}));
 const r=createHistoricalArchiveReview(a,works);
 assert.equal(r.history.id,"Q171195");assert.equal(r.reviewCount,2);
 assert.deepEqual(r.analysisWorks,works.slice(0,2));
 assert.equal(a.wikidataId,undefined);
});
test("ordinary modern authors and historical editions are not excluded by date alone",()=>{
 const a={wikidataId:"Q60025",displayName:"Hannah Arendt"};
 const w={title:"The Human Condition",year:2025,authors:[{name:"Hannah Arendt"},{name:"Translator"}]};
 const r=createHistoricalArchiveReview(a,[w]);
 assert.equal(r.reviewCount,0);assert.deepEqual(r.analysisWorks,[w]);
 assert.equal(r.decisions.get(w).suppressCollaboration,true);
 const ordinary={displayName:"Another author",id:"123"};
 assert.equal(createHistoricalArchiveReview(ordinary,[w]).decisions.size,0);
});
