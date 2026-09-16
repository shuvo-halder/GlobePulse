from fastapi import FastAPI
from app.api.router import api_router

app = FastAPI(
    title="GlobePulse AI Service",
    description="AI Analysis Service for Global Threat Intelligence",
    version="1.0.0",
)

@app.get("/health")
def health_check():
    return {"status": "healthy", "service": "AI Analysis Service"}

# Include the existing AI analysis router under /api/v1
app.include_router(api_router, prefix="/api/v1")
