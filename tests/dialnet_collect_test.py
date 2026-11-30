import sys
import unittest
from pathlib import Path
from urllib.parse import urlsplit,parse_qsl
from xml.sax.saxutils import quoteattr
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"/"recovery"))
import dialnet_collect as c
from dialnet_index import open_index,get
from dialnet_oai import OAI,DC,OAI_DC

def response(url,body):
    attrs=" ".join(k+"="+quoteattr(v) for k,v in parse_qsl(urlsplit(url).query))
    return (f'<OAI-PMH xmlns="{OAI}" xmlns:dc="{DC}" xmlns:odc="{OAI_DC}"><request {attrs}>{c.ENDPOINT}</request>'+body+"</OAI-PMH>").encode()

def record_page(url):
    return response(url,'<ListRecords><record><header><identifier>fixture:1</identifier><datestamp>2026-01-01</datestamp><setSpec>fixture</setSpec></header><metadata><odc:dc><dc:title>Ética</dc:title></odc:dc></metadata></record></ListRecords>')

def config():
    return {"provider":"dialnet","endpoint":c.ENDPOINT,"localMetadataHarvestApproved":True,"termsUrl":c.TERMS,
            "reviewReference":"synthetic only","approvedSets":["fixture"],
            "discovery":{"provider":"dialnet","endpoint":c.ENDPOINT,"complete":True,"observedAt":c.utc(),"sets":[{"spec":"fixture","name":"Fixture"}]}}

class CollectorTest(unittest.TestCase):
    def setUp(self): self.db=open_index(":memory:","fixture")
    def tearDown(self): self.db.close()
    def test_approval_precedes_network(self):
        for conf in [{}, {**config(),"approvedSets":[]}, {**config(),"localMetadataHarvestApproved":False}]:
            with self.assertRaises(ValueError): c.collect(self.db,conf,"fixture",fetch=lambda _:self.fail("network"))
    def test_success_and_provenance_atomic(self):
        result=c.collect(self.db,config(),"fixture",fetch=record_page)
        self.assertTrue(result["checkpoint"]["complete"])
        self.assertEqual(self.db.execute("select count(*) from page_evidence").fetchone()[0],1)
    def test_bad_echo_keeps_checkpoint(self):
        with self.assertRaises(c.ProtocolError):
            c.collect(self.db,config(),"fixture",fetch=lambda u:record_page(u.replace("fixture","other")))
        self.assertEqual(get(self.db,"checkpoint")["pages"],0)
    def test_throttle_persists(self):
        def fail(_): raise c.StopHarvest("429",120)
        with self.assertRaises(c.StopHarvest): c.collect(self.db,config(),"fixture",fetch=fail,clock=lambda:100)
        self.assertEqual(get(self.db,"networkNotBefore"),220)
        with self.assertRaises(c.StopHarvest): c.collect(self.db,config(),"fixture",fetch=lambda _:self.fail("network"),clock=lambda:101)
    def test_discovery(self):
        found=c.discover(fetch=lambda u:response(u,"<ListSets><set><setSpec>fixture</setSpec><setName>Fixture</setName></set></ListSets>"))
        self.assertEqual(found["sets"][0]["spec"],"fixture")
        self.assertTrue(found["complete"])
    def test_retry_after(self):
        self.assertEqual(c.retry_seconds("120"),120)
        self.assertEqual(c.retry_seconds("bad"),60)
if __name__=="__main__": unittest.main()
