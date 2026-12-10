from fastapi import APIRouter

from app.core.deps import CurrentOrg, DbSession
from app.schemas.participant import DashboardSummary
from app.services import stats_service

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary")
def summary(db: DbSession, org: CurrentOrg) -> DashboardSummary:
    return stats_service.dashboard_summary(db, org)
