import unittest
from types import SimpleNamespace
from tests_chat_regression import TODAY, TX, CAT, get_chat_ai_service, resolve_followup
from app.services.debt_qa_service import DebtQAService

class ComparisonV8(unittest.TestCase):
    def ask(self,q,history=None):
        service=get_chat_ai_service()
        if history:
            q=resolve_followup(service,SimpleNamespace(question=q,history=[{'role':'user','content':h} for h in history],category_catalog=CAT),TODAY)
        return service.answer(user_id='test',question=q,transactions=TX+[{'id':'extra','money':2000000,'dateTime':'2026-11-02T08:00:00','categoryId':'salary'}],category_catalog=CAT,reference_date=TODAY)
    def test_expense_previous(self):
        for q in ['so sánh chi tiêu tháng này với tháng trước','so sánh chi phí tháng này với tháng trước','so sánh chi tháng này với tháng trước']:
            with self.subTest(q=q):
                e=self.ask(q)['evidence'];self.assertEqual((e['direction'],e['current']['amount'],e['previous']['amount'],e['changePercent']),('expense',60000,50000,20));self.assertNotIn('salary',[c['categoryId'] for c in e['categories']])
    def test_expense_fixed(self):
        e=self.ask('so sánh chi tiêu tháng này với tháng 9')['evidence'];self.assertEqual((e['current']['amount'],e['previous']['amount']),(60000,30000))
    def test_expense_full_month(self):
        e=self.ask('so sánh chi tiêu tháng này với tháng 9 cả tháng')['evidence'];self.assertEqual(e['previous']['amount'],40000)
    def test_income(self):
        e=self.ask('so sánh thu nhập tháng này với tháng trước')['evidence'];self.assertEqual((e['direction'],e['current']['amount'],e['previous']['amount']),('income',1000000,2000000))
    def test_both(self):
        e=self.ask('so sánh thu và chi tháng này với tháng trước')['evidence'];self.assertIsNone(e['current']['amount']);self.assertIsNone(e['change']);self.assertEqual(e['metrics']['income']['change'],-1000000);self.assertEqual(e['metrics']['expense']['change'],10000);self.assertEqual(e['metrics']['net']['current'],940000)
    def test_short(self):
        for q in ['thu và chi','thu chi','chi và thu','thu và chi tháng này','các khoản thu và chi']:
            with self.subTest(q=q):
                e=self.ask(q)['evidence'];self.assertEqual((e['income'],e['expense']),(1000000,60000));self.assertIsNone(e['amount'])
    def test_switch_history(self):
        e=self.ask('còn thu và chi',['ăn uống tháng này bao nhiêu'])['evidence'];self.assertEqual((e['income'],e['expense']),(1000000,60000))
    def test_switch_debt_history(self):
        self.assertFalse(DebtQAService.is_debt_question('còn thu và chi',[{'role':'user','content':'tôi đang nợ ai'}]))
    def test_category(self):
        e=self.ask('so sánh chi tiêu ăn uống tháng này với tháng 9')['evidence'];self.assertEqual((e['current']['amount'],e['previous']['amount']),(15000,30000))
    def test_english(self):
        r=self.ask('compare income and expenses this month and last month');self.assertIn('Income:',r['answer']);self.assertIn('Expenses:',r['answer']);self.assertNotIn('Spending increased',r['answer'])
    def test_zero_base(self):
        e=self.ask('so sánh thu nhập tháng này với tháng 9')['evidence'];self.assertIsNone(e['changePercent'])
