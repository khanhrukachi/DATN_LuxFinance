"""Offline regression tests; real finance/debt engines, no Firebase credentials."""
import os
os.environ['AI_ADMIN_CAPTURE_ENABLED'] = '0'
import unittest
from datetime import date
from types import SimpleNamespace
from app.services.chat_ai_service import get_chat_ai_service, resolve_followup
from app.services.debt_qa_service import DebtQAService

TODAY = date(2026, 12, 27)
CAT = [{'id':'expense','display_name':'Chi phí','isParent':True},
       {'id':'eating','display_name':'Ăn uống','parent':'expense_living'},
       {'id':'move','display_name':'Di chuyển','parent':'expense_living'},
       {'id':'fun_play','display_name':'Vui chơi','parent':'expense_unexpected'},
       {'id':'salary','display_name':'Lương','parent':'income'}]
TX = [{'id':str(i),'money':m,'dateTime':d+'T08:00:00','categoryId':c} for i,(m,d,c) in enumerate([
    (-15000,'2026-12-01','eating'),(-20000,'2026-12-02','move'),(-25000,'2026-12-03','fun_play'),
    (-30000,'2026-09-01','eating'),(-10000,'2026-09-30','move'),(-50000,'2026-11-01','eating'),
    (1000000,'2026-12-01','salary')])]
SNAP={'contacts':[{'id':'contact-a','name':'Nguyễn Văn An'},{'id':'contact-b','name':'Trần Văn Bình'}],
      'items':[{'id':'debt-a','direction':'lend','contactId':'contact-a','amount':100000,'date':'2026-12-01','payments':[]},
               {'id':'debt-b','direction':'borrow','contactId':'contact-b','amount':200000,'date':'2026-12-01','payments':[]}]}

class FinanceRegression(unittest.TestCase):
    @classmethod
    def setUpClass(cls): cls.service=get_chat_ai_service()
    def ask(self,q,history=None,today=TODAY):
        if history:
            q=resolve_followup(self.service,SimpleNamespace(question=q,history=[{'role':'user','content':x} for x in history],category_catalog=CAT),today)
        return self.service.answer(user_id='test',question=q,transactions=TX,category_catalog=CAT,reference_date=today)
    def test_specific_category(self):
        for q,c,a in [('chi phí, Ăn Uống tháng này là bao nhiêu','eating',15000),('Chi tiêu ăn uống tháng này','eating',15000),('chi phí di chuyển tháng này','move',20000),('chi phí vui chơi tháng này','fun_play',25000),('ăn uống','eating',15000)]:
            with self.subTest(q=q):
                r=self.ask(q)['evidence'];self.assertEqual(r['amount'],a);self.assertEqual(r['matchedCategories'],[c]);self.assertEqual(len(r['categories']),1)
    def test_total_expense(self): self.assertEqual(self.ask('Tổng chi tiêu tháng này')['evidence']['amount'],60000)
    def test_month_comparison(self):
        for q,cur,prev in [('so sánh tháng này với tháng 9','2026-12-01','2026-09-01'),('so sánh tháng 9 với tháng này','2026-09-01','2026-12-01'),('so sánh tháng này với tháng trước','2026-12-01','2026-11-01'),('so sánh tháng 12 với tháng 9','2026-12-01','2026-09-01')]:
            with self.subTest(q=q):
                r=self.ask(q)['evidence'];self.assertEqual(r['current']['startDate'],cur);self.assertEqual(r['previous']['startDate'],prev)
    def test_category_month_comparison(self):
        r=self.ask('So sánh chi tiêu ăn uống tháng này với tháng 9')['evidence'];self.assertEqual(r['current']['amount'],15000);self.assertEqual(r['previous']['amount'],30000)
    def test_month_analysis(self):
        for q,month in [('phân tích tháng này','12'),('phân tích tháng hiện tại','12'),('phân tích tháng trước','11'),('Hãy phân tích tháng vừa rồi giúp tôi','11'),('tháng trước','11'),('Phân tích tháng 9','09')]:
            with self.subTest(q=q):
                r=self.ask(q);self.assertEqual(r['intent'],'financial_overview');self.assertEqual(r['evidence']['current']['startDate'],f'2026-{month}-01')
    def test_followup_category(self): self.assertEqual(self.ask('tháng trước',['Ăn uống tháng này bao nhiêu'])['evidence']['amount'],50000)
    def test_followup_analysis(self): self.assertEqual(self.ask('tháng trước',['Phân tích tháng này'])['evidence']['current']['startDate'],'2026-11-01')
    def test_new_category_not_old(self): self.assertEqual(self.ask('còn vui chơi tháng này',['Ăn uống tháng này'])['evidence']['amount'],25000)
    def test_year_rollover(self):
        r=self.ask('phân tích tháng trước',today=date(2027,1,5));self.assertEqual(r['evidence']['current']['startDate'],'2026-12-01')
    def test_english_category(self): self.assertEqual(self.ask('How much did I spend on food this month?')['evidence']['amount'],15000)
    def test_invalid_month(self): self.assertEqual(self.ask('phân tích tháng 13')['intent'],'period_clarification')
    def test_daily_average(self): self.assertAlmostEqual(self.ask('ăn uống tháng này')['evidence']['dailyAverage'],555.56,places=2)

class DebtRegression(unittest.TestCase):
    def ask(self,q): return DebtQAService().answer(question=q,snapshot=SNAP,reference_date=TODAY)
    def test_receivable(self):
        for q in ['có ai nợ tiền tôi không','có ai mượn tiền tôi không','ai đang nợ tôi','ai vay tiền của tôi','ai đang mượn tiền mình']:
            with self.subTest(q=q):
                r=self.ask(q);self.assertEqual(r['evidence']['direction'],'lend');self.assertEqual(r['evidence']['lendRemaining'],100000);self.assertEqual(r['evidence']['borrowRemaining'],0);self.assertIn('Nguyễn Văn An',r['answer']);self.assertNotIn('Trần Văn Bình',r['answer']);self.assertNotIn('cần trả',r['answer'])
    def test_payable(self):
        r=self.ask('tôi đang nợ ai');self.assertEqual(r['evidence']['direction'],'borrow');self.assertEqual(r['evidence']['borrowRemaining'],200000);self.assertNotIn('cần thu',r['answer'])
    def test_both(self):
        r=self.ask('tổng công nợ');self.assertEqual(r['evidence']['direction'],'both');self.assertEqual(r['evidence']['remaining'],300000)
    def test_switch_to_spending(self): self.assertFalse(DebtQAService.is_debt_question('Chi phí ăn uống tháng này là bao nhiêu',[{'role':'user','content':'Có ai nợ tiền tôi không'}]))
    def test_empty_receivables(self):
        r=DebtQAService().answer(question='Có ai nợ tiền tôi không',snapshot={'items':[SNAP['items'][1]],'contacts':SNAP['contacts']},reference_date=TODAY);self.assertEqual(r['evidence']['lendRemaining'],0);self.assertNotIn('Trần Văn Bình',r['answer'])

if __name__=='__main__': unittest.main()
