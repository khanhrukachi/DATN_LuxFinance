"""FCM delivery for an already committed notification campaign."""
import logging
from firebase_admin import messaging

log = logging.getLogger(__name__)


def tokens_from(data):
    # Explicit schema: users/<uid>.fcmToken or fcmTokens (array).
    values = data.get('fcmTokens', [])
    values = values if isinstance(values, list) else []
    return {v.strip() for v in [data.get('fcmToken'), *values]
            if isinstance(v, str) and 0 < len(v.strip()) <= 4096}


def send_push(client, app, recipients, title, body, campaign_id):
    refs = [client.collection('users').document(uid) for uid in recipients]
    docs = {s.id: s.to_dict() or {} for s in client.get_all(refs)}
    tokens = set()
    missing = 0
    for uid in recipients:
        values = tokens_from(docs.get(uid, {}))
        if not values:
            missing += 1
        tokens.update(values)
    result = {'status': 'no_devices', 'devices': len(tokens), 'accepted': 0,
              'failed': 0, 'unknown': 0, 'usersWithoutToken': missing, 'errors': {}}
    ordered = sorted(tokens)
    for start in range(0, len(ordered), 100):
        batch = ordered[start:start+100]
        try:
            response = messaging.send_each_for_multicast(messaging.MulticastMessage(
                tokens=batch, notification=messaging.Notification(title=title, body=body),
                data={'type': 'system', 'campaignId': campaign_id,
                      'notificationId': 'admin_' + campaign_id},
                android=messaging.AndroidConfig(priority='high'),
                apns=messaging.APNSConfig(payload=messaging.APNSPayload(
                    aps=messaging.Aps(sound='default')))), app=app)
            result['accepted'] += response.success_count
            result['failed'] += response.failure_count
            for item in response.responses:
                if not item.success:
                    code = type(item.exception).__name__
                    result['errors'][code] = result['errors'].get(code, 0) + 1
        except Exception as exc:
            code = type(exc).__name__
            log.warning('FCM batch outcome unknown: %s', code)
            result['unknown'] += len(batch)
            result['errors'][code] = result['errors'].get(code, 0) + len(batch)
    if tokens:
        result['status'] = ('unknown' if result['unknown'] else
                            'partial' if result['accepted'] and result['failed'] else
                            'failed' if result['failed'] else 'accepted')
    return result
