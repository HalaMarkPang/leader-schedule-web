"""手机网页：填写领导工作安排并生成 Word。"""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import List
from urllib.parse import quote

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from fill_docx import DEFAULT_LEADERS, LeaderSchedule, default_leaders_payload, fill_document

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"

app = FastAPI(title="领导工作安排网页", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class LeaderIn(BaseModel):
    name: str
    today_am: str = ""
    today_pm: str = ""
    yesterday_am: str = ""
    yesterday_pm: str = ""


class GenerateRequest(BaseModel):
    date: str = Field(..., description="YYYY-MM-DD")
    leaders: List[LeaderIn]


@app.get("/")
def home():
    return FileResponse(STATIC / "index.html")


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/leaders")
def leaders():
    return {"leaders": default_leaders_payload(), "names": DEFAULT_LEADERS}


@app.post("/api/generate")
def generate(req: GenerateRequest):
    try:
        schedule_date = datetime.strptime(req.date, "%Y-%m-%d").date()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="date must be YYYY-MM-DD") from exc

    if len(req.leaders) != 10:
        raise HTTPException(status_code=400, detail="需要恰好 10 位领导（与模板行数一致）")

    leaders = [
        LeaderSchedule(
            name=item.name,
            today_am=item.today_am,
            today_pm=item.today_pm,
            yesterday_am=item.yesterday_am,
            yesterday_pm=item.yesterday_pm,
        )
        for item in req.leaders
    ]

    try:
        data = fill_document(leaders, schedule_date)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    filename = f"经开区管委会（区政府）领导{schedule_date.month}月{schedule_date.day}日工作安排.docx"
    encoded = quote(filename)
    headers = {
        "Content-Disposition": f"attachment; filename=\"schedule.docx\"; filename*=UTF-8''{encoded}"
    }
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers=headers,
    )


app.mount("/static", StaticFiles(directory=str(STATIC)), name="static")


def main():
    import uvicorn

    uvicorn.run("server:app", host="0.0.0.0", port=8787, reload=False)


if __name__ == "__main__":
    main()
