"""Shared FastAPI dependencies (DB session + authenticated User row)."""
from fastapi import Depends, HTTPException
from sqlalchemy.orm import Session

from db import get_db
from db_table import User
from security import get_current_user_email


def get_current_user(
    db: Session = Depends(get_db),
    email: str = Depends(get_current_user_email),
) -> User:
    """
    Resolve the logged-in user from JWT (`sub` = email) and the database.
    Raises 401 if the token user no longer exists (stale token).
    """
    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found or token is stale")
    return user
