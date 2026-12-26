"""Compare two independent analytical outputs by city and hour."""

from src.common.analysis_schema import KEY


def differences(etl, other, *, target='elt'):
    if list(etl) != list(other):
        raise ValueError("Analytical column names or order differ")
    left = etl.set_index(KEY, verify_integrity=True)
    right = other.set_index(KEY, verify_integrity=True)
    a, b = left.align(right, join="inner", axis=0)
    left_only, right_only = len(left) - len(a), len(right) - len(b)
    different = ~(a.eq(b).fillna(False) | (a.isna() & b.isna()))
    hours = int(different.any(axis=1).sum())
    return {"etl_rows": len(left), f"{target}_rows": len(right), "columns": len(etl.columns),
            "only_etl": left_only, f"only_{target}": right_only, "different_hours": hours,
            "match": bool(len(a) and not (left_only or right_only or hours)),
            "by_column": different.sum().to_dict()}
