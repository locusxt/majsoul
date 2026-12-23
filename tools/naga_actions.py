"""NAGA 的吃牌编号按被吃牌在顺子里的位置区分，不可相加后比较首选。"""
from mj import norm

CHI = {1: '低吃', 2: '中吃', 3: '高吃'}


def chi_kinds(tile, hand):
    """从手中的两张配牌推断吃法；赤五和普通五位置相同。"""
    tile = norm(tile)
    if len(tile) != 2 or tile[1] not in 'mps':
        return set()
    ranks = {int(t[0]) for t in hand if norm(t).endswith(tile[1])}
    n = int(tile[0])
    return {kind for kind in CHI if set(range(n-kind+1, n-kind+4)) - {n} <= ranks}


def chi_kind(msg):
    if str(msg.get('kind')) in ('1', '2', '3'):
        return int(msg['kind'])
    kinds = chi_kinds(msg.get('pai', ''), msg.get('consumed', []))
    return next(iter(kinds)) if len(kinds) == 1 else None
