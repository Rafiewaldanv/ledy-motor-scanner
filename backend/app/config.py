import os

from dotenv import load_dotenv

load_dotenv()


class Settings:
    database_url: str = os.getenv(
        "DATABASE_URL",
        "postgresql+psycopg://ledy:ledy_local_password@localhost:5432/ledy_motor",
    )
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    ai_model: str = os.getenv("AI_MODEL", "gemini-helium")
    ai_thinking_level: str = os.getenv("AI_THINKING_LEVEL", "high")
    ai_base_url: str = os.getenv("AI_BASE_URL", "")
    ai_max_output_tokens: int = int(os.getenv("AI_MAX_OUTPUT_TOKENS", "16384"))
    cors_origins: list[str] = [
        o.strip()
        for o in os.getenv(
            "CORS_ORIGINS", "http://localhost:8080,http://localhost:5173"
        ).split(",")
        if o.strip()
    ]


settings = Settings()
