import unittest
from unittest.mock import MagicMock
from tests_chat_regression import TODAY, TX, CAT, get_chat_ai_service
from app.services.wallet_balance import read_wallet_balance
from app.services.debt_qa_service import DebtQAService

class MetricsV7(unittest.TestCase):
    def ask(self,q,context=None):
        return get_chat_ai_service().answer(user_id='test',question=q,transactions=TX,category_catalog=CAT,advisor_context=context or {},reference_date=TODAY)
    def budgets(self):
        return {'budgets':[dict(categoryId=c,limit=100000,spent=x) for c,x in [('eating',120000),('move',85000),('fun_play',50000),('salary',100000)]]}
    def test_over(self):
        self.assertEqual([r['categoryId'] for r in self.ask('danh mục nào vượt ngân sách',self.budgets())['evidence']['budgets']],['eating'])
    def test_near(self):
        self.assertEqual([r['categoryId'] for r in self.ask('danh mục nào gần vượt ngân sách',self.budgets())['evidence']['budgets']],['move'])
    def test_not_over(self):
        self.assertEqual({r['categoryId'] for r in self.ask('danh mục nào chưa vượt ngân sách',self.budgets())['evidence']['budgets']},{'move','fun_play','salary'})
    def test_all(self):
        self.assertEqual(len(self.ask('ngân sách tháng này',self.budgets())['evidence']['budgets']),4)
    def test_no_match(self):
        c={'budgets':[dict(categoryId='eating',limit=100,spent=10)]};r=self.ask('danh mục nào vượt ngân sách',c);self.assertEqual(r['evidence']['budgets'],[]);self.assertIn('Không tìm thấy',r['answer'])
    def test_balance_income(self):
        r=self.ask('số dư và thu nhập tháng này',{'available_balance':1234567});self.assertEqual(r['evidence']['availableBalance'],1234567);self.assertEqual(r['evidence']['income'],1000000)
    def test_balance_only(self):
        r=self.ask('số dư còn lại',{'available_balance':0});self.assertEqual(r['evidence']['availableBalance'],0);self.assertNotIn('income',r['evidence'])
    def test_missing(self):
        r=self.ask('số dư và thu nhập tháng này');self.assertIsNone(r['evidence']['availableBalance']);self.assertEqual(r['evidence']['income'],1000000);self.assertIn('available_balance',r['needsInput'])
    def test_combined(self):
        for q in ['tổng thu và chi của tôi tháng này bao nhiêu','tổng thu nhập và chi tiêu tháng này','tổng thu chi tháng này']:
            r=self.ask(q)['evidence'];self.assertEqual((r['income'],r['expense'],r['net']),(1000000,60000,940000))
    def test_historical(self):
        r=self.ask('số dư tháng trước',{'available_balance':500});self.assertIsNone(r['evidence']['availableBalance'])
    def test_english(self):
        r=self.ask('What is my balance?',{'available_balance':123});self.assertIn('123 VND',r['answer']);r=self.ask('total income and expenses this month');self.assertIn('60,000 VND',r['answer'])
    def test_debt_history(self):
        self.assertFalse(DebtQAService.is_debt_question('số dư còn lại',[{'role':'user','content':'tôi nợ ai'}]))
    def test_wallet_read(self):
        client=MagicMock();client.collection.return_value.document.return_value.get.return_value.to_dict.return_value={'money':0};self.assertEqual(read_wallet_balance('test',client),0);client.collection.assert_called_once_with('info');client.collection.return_value.document.assert_called_once_with('test')
