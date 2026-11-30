import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"/"recovery"))
import dialnet_index as d
from dialnet_oai import OAI, DC, OAI_DC

def page(records, token=None):
    body="".join(records)
    if token is not None: body+="<resumptionToken>"+token+"</resumptionToken>"
    return (f'<OAI-PMH xmlns="{OAI}" xmlns:dc="{DC}" xmlns:odc="{OAI_DC}"><ListRecords>'+body+"</ListRecords></OAI-PMH>").encode()
def rec(key="1",date="2020-01-01",set_id="fixture",title="Ética",deleted=False):
    attr=' status="deleted"' if deleted else ""
    meta="" if deleted else f"<metadata><odc:dc><dc:title>{title}</dc:title></odc:dc></metadata>"
    return f"<record><header{attr}><identifier>{key}</identifier><datestamp>{date}</datestamp><setSpec>{set_id}</setSpec></header>{meta}</record>"

class IndexTests(unittest.TestCase):
    def setUp(self): self.db=d.open_index(":memory:","fixture")
    def tearDown(self): self.db.close()
    def test_checkpoint_and_delta_tombstone(self):
        d.apply_page(self.db,page([rec()],"next"))
        with self.assertRaises(ValueError): d.apply_page(self.db,page([rec("2")]))
        d.apply_page(self.db,page([rec("2")]),"next")
        self.assertTrue(d.summary(self.db)["checkpoint"]["complete"])
        d.begin_delta(self.db,"2020-01-01")
        d.apply_page(self.db,page([rec(date="2020-01-02",deleted=True)]))
        self.assertIn('"deleted"',self.db.execute("SELECT payload FROM records WHERE id='1'").fetchone()[0])
    def test_atomic_wrong_set_and_duplicate(self):
        for bad in [page([rec(),rec("2",set_id="other")]),page([rec(),rec()])]:
            with self.assertRaises(ValueError): d.apply_page(self.db,bad)
            self.assertEqual(d.summary(self.db)["stored"],0)
            self.assertEqual(d.summary(self.db)["checkpoint"]["pages"],0)
    def test_repeated_token(self):
        d.apply_page(self.db,page([rec()],"a"))
        d.apply_page(self.db,page([rec("2")],"b"),"a")
        with self.assertRaises(ValueError): d.apply_page(self.db,page([rec("3")],"a"),"b")
        self.assertEqual(d.summary(self.db)["stored"],2)
    def test_same_date_conflict(self):
        d.apply_page(self.db,page([rec()]))
        d.begin_delta(self.db,"2020-01-01")
        with self.assertRaises(ValueError): d.apply_page(self.db,page([rec(title="Otro")]))
        self.assertFalse(d.summary(self.db)["checkpoint"]["complete"])
if __name__=="__main__": unittest.main()
