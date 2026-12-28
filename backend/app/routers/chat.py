"""Mount this router once. Existing Firebase Admin initialization is reused."""
from __future__ import annotations
import logging
import uuid
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException, Request
from app.security.firebase_auth import authenticated_uid
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

router = APIRouter(prefix='/chat', tags=['financial-chat'])
logger = logging.getLogger(__name__)


class ChatRequest(BaseModel):
    user_id: str | None = Field(default=None, min_length=1, max_length=128)
    question: str = Field(min_length=1, max_length=2000)
    transactions: list[dict[str, Any]] = Field(default_factory=list, max_length=10000)
    category_catalog: list[dict[str, Any]] = Field(default_factory=list, max_length=500)
    advisor_context: dict[str, Any] = Field(default_factory=dict)
    history: list[dict[str, str]] = Field(default_factory=list, max_length=6)
    debt_contact_id: str | None = Field(default=None,min_length=1,max_length=128)
    debt_id: str | None = Field(default=None,min_length=1,max_length=128)


def resolve_followup(service, request, today):
    from ..services.chat_ai_service import resolve_followup as resolve
    return resolve(service, request, today)


@router.post('/ask')
async def ask(request: ChatRequest, raw_request: Request, uid: str = Depends(authenticated_uid)):
    if request.user_id is not None and uid != request.user_id:
        raise HTTPException(403, detail='User mismatch')
    if not request.question.strip():
        raise HTTPException(422, detail='Question cannot be blank')
    budgets = request.advisor_context.get('budgets', [])
    if not isinstance(budgets,list) or len(budgets)>1000 or not all(isinstance(b,dict) for b in budgets):
        raise HTTPException(422, detail='budgets phải chứa tối đa 1000 object.')
    request_id = getattr(raw_request.state, 'request_id', uuid.uuid4().hex[:12])
    # Read debt evidence directly from the authenticated user's Firestore path.
    # This happens BEFORE the old spending/model service and followup resolver.
    from ..services.debt_qa_service import DebtQAService
    if DebtQAService.is_debt_question(request.question,request.history) or request.debt_id or request.debt_contact_id:
        from ..services.debt_repository import DebtRepository, DebtDataUnavailable
        try:
            snapshot=await run_in_threadpool(DebtRepository().load,uid)
            result=await run_in_threadpool(DebtQAService().answer,
                question=request.question,snapshot=snapshot,
                reference_date=datetime.now(ZoneInfo('Asia/Ho_Chi_Minh')).date(),
                history=request.history,contact_id=request.debt_contact_id,debt_id=request.debt_id)
            result.update(requestId=request_id,question=request.question)
            return result
        except DebtDataUnavailable as exc:
            logger.warning('Debt data unavailable request_id=%s',request_id)
            raise HTTPException(503,detail={'code':'debt_data_unavailable','message':str(exc),'requestId':request_id}) from None
        except (ValueError,TypeError) as exc:
            raise HTTPException(422,detail={'code':'invalid_debt_query','message':str(exc),'requestId':request_id}) from None
    try:
        from ..services.chat_ai_service import get_chat_ai_service, plain
        service = await run_in_threadpool(get_chat_ai_service)
        today = datetime.now(ZoneInfo('Asia/Ho_Chi_Minh')).date()
        question = resolve_followup(service, request, today)
        from ..services.chat_ai_service import folded
        from ..services.chat_query_engine import is_balance_request, valid_balance
        context = dict(request.advisor_context)
        if is_balance_request(folded(question)) and not any(valid_balance(context.get(k)) for k in ('available_balance', 'current_balance')):
            try:
                from ..services.wallet_balance import read_wallet_balance
                balance = await run_in_threadpool(read_wallet_balance, uid)
                if balance is not None:
                    context.update(available_balance=balance, balance_source='authenticated_firestore_info_money')
            except Exception:
                logger.warning('Wallet balance unavailable request_id=%s', request_id)
        result = await run_in_threadpool(service.answer,
            user_id=uid, question=question, transactions=request.transactions,
            category_catalog=request.category_catalog, advisor_context=context,
            reference_date=today)
        result.update(requestId=request_id, question=request.question)
        return plain(result)
    except (ImportError, ModuleNotFoundError):
        logger.exception('Chat dependency failure request_id=%s', request_id)
        raise HTTPException(503, detail={'code':'chat_dependency_unavailable','requestId':request_id})
    except Exception:
        logger.exception('Chat processing failure request_id=%s', request_id)
        raise HTTPException(500, detail={'code':'chat_processing_failed','requestId':request_id})


@router.get('/capabilities')
def capabilities():
    return {'status':'ok','revision':'finance_category_chat_v8_bilingual','languages':['vi','en'],'currency':'VND',
            'capabilities':['category_definition','category_summary','category_average',
              'category_share','category_comparison','period_comparison','transaction_details',
              'budget_status','financial_metrics','wallet_balance','spending_forecast','behavior_analysis','anomaly_analysis',
              'financial_recommendations','payment_capacity'],
            'forecastDays':{'min':1,'max':30},'maxTransactions':10000,
            'debtRevision':'debt_qa_v3_bilingual','debtLanguages':['vi','en'],'debtSource':'authenticated_firestore',
            'debtCapabilities':['totals','people','person_balance','payments','payment_count','last_payment','due_dates','overdue','upcoming','settled','partial','unpaid','no_due_date','ranking','wallet_capacity','historical_balance','followups'],
            'debtWrites':False,'debtMaxRecords':10000}
