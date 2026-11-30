import json
import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"/"recovery"))
import dialnet_export as e
from dialnet_index import open_index,apply_page
from dialnet_oai import OAI,DC,OAI_DC,ENDPOINT

def page():
    body=""
    for key in ("b","a"):
        body+=f"<record><header><identifier>{key}</identifier><datestamp>2020-01-01</datestamp><setSpec>fixture</setSpec></header><metadata><odc:dc><dc:title>Ética {key}</dc:title></odc:dc></metadata></record>"
    return (f'<OAI-PMH xmlns="{OAI}" xmlns:dc="{DC}" xmlns:odc="{OAI_DC}"><ListRecords>'+body+"</ListRecords></OAI-PMH>").encode()

ev={"provider":"dialnet","endpoint":ENDPOINT,"set":"fixture","approvalSha256":"a"*64,"requestSha256":"b"*64,"responseSha256":"c"*64,"observedAt":"2020-01-01T00:00:00+00:00"}
approval={"provider":"dialnet","termsUrl":e.TERMS,"approvedSet":"fixture","localCorpusExportApproved":True,"reviewReference":"synthetic only","harvestApprovalHashes":["a"*64]}

class ExportTests(unittest.TestCase):
    def setUp(self):
        self.db=open_index(":memory:","fixture")
        self.tmp=tempfile.TemporaryDirectory()
        self.root=Path(self.tmp.name)
    def tearDown(self):
        self.db.close()
        self.tmp.cleanup()
    def test_deterministic_shards_and_verification(self):
        apply_page(self.db,page(),evidence=ev)
        a=e.export_corpus(self.db,approval,self.root/"a",shard_records=1)
        b=e.export_corpus(self.db,approval,self.root/"b",shard_records=1)
        self.assertEqual(a,b)
        self.assertEqual(len(a["shards"]),2)
        self.assertEqual(e.verify_corpus(self.root/"a")["counts"],{"active":2,"deleted":0})
        self.assertEqual(json.loads((self.root/"a"/"records-00000.json").read_bytes())[0]["oai_id"],"a")
    def test_untracked_page_not_exported(self):
        apply_page(self.db,page())
        with self.assertRaises(ValueError):e.export_corpus(self.db,approval,self.root/"out")
        self.assertFalse((self.root/"out").exists())
    def test_incomplete_and_unapproved(self):
        with self.assertRaises(ValueError):e.export_corpus(self.db,approval,self.root/"out")
        apply_page(self.db,page(),evidence=ev)
        with self.assertRaises(ValueError):e.export_corpus(self.db,{**approval,"harvestApprovalHashes":["d"*64]},self.root/"out")
        self.assertFalse((self.root/"out").exists())
    def test_tamper_and_no_overwrite(self):
        apply_page(self.db,page(),evidence=ev)
        out=self.root/"out"
        e.export_corpus(self.db,approval,out)
        with self.assertRaises(ValueError):e.export_corpus(self.db,approval,out)
        (out/"records-00000.json").write_text("[]")
        with self.assertRaises(ValueError):e.verify_corpus(out)
if __name__=="__main__":unittest.main()
