from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.usuarios import Usuario
from app.schemas.pos import (
    DevolucionVentaCreate,
    POSCommissionConfig,
    ReembolsoVentaConfirm,
    VentaCreate,
    VentaEsperaCreate,
    VentaResponse,
)
from app.services.pos_service import POSService, VentaEsperaService


router = APIRouter()


@router.get("/")
def get_pos():
    return {"status": "ok", "modulo": "Punto de Venta"}


@router.get("/configuracion-comision")
def get_commission_config(db: Session = Depends(get_db)):
    return POSService.get_commission_config(db)


@router.put("/configuracion-comision", response_model=POSCommissionConfig)
def save_commission_config(payload: POSCommissionConfig, db: Session = Depends(get_db)):
    return POSService.save_commission_config(db, payload.comision_tarjeta_porcentaje)


@router.get("/ventas/historial")
def sales_history(
    desde: date | None = None,
    hasta: date | None = None,
    marca_id: int | None = Query(default=None, gt=0),
    metodo_pago: str | None = Query(default=None, max_length=100),
    buscar: str | None = Query(default=None, max_length=100),
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
):
    return POSService.list_sales(db, desde, hasta, marca_id, metodo_pago, buscar, pagina, por_pagina)


@router.get("/devoluciones/ventas")
def sales_for_returns(
    desde: date | None = None,
    hasta: date | None = None,
    codigo: str | None = Query(default=None, max_length=30),
    producto: str | None = Query(default=None, max_length=100),
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
):
    return POSService.list_sales_for_returns(db, desde, hasta, codigo, producto, pagina, por_pagina)


def _database_error_detail(exc: Exception) -> str:
    original = getattr(exc, "orig", None)
    diagnostic = getattr(original, "diag", None)
    return getattr(diagnostic, "message_primary", None) or "No se pudo completar la operación. Revisa el estado de la factura y vuelve a intentar."


@router.post("/devoluciones")
def register_return(
    payload: DevolucionVentaCreate,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user),
):
    try:
        return POSService.register_return(
            db, payload.venta_id, payload.motivo,
            [line.dict() for line in payload.lineas], current_user.id,
        )
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_database_error_detail(exc)) from exc


@router.post("/devoluciones/{devolucion_id}/reembolso")
def confirm_refund(
    devolucion_id: int,
    payload: ReembolsoVentaConfirm,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user),
):
    try:
        return POSService.confirm_refund(db, devolucion_id, payload.referencia, current_user.id)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_database_error_detail(exc)) from exc


@router.post("/ventas", response_model=VentaResponse, status_code=status.HTTP_201_CREATED)
def create_sale(
    sale_in: VentaCreate,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_user),
):
    try:
        return POSService.create_sale(db, sale_in, current_user.id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"No se pudo emitir la factura: {exc}") from exc


@router.get("/ventas-espera")
def list_held_sales(db: Session = Depends(get_db)):
    return VentaEsperaService.list(db)


@router.post("/ventas-espera", status_code=status.HTTP_201_CREATED)
def hold_sale(payload: VentaEsperaCreate, db: Session = Depends(get_db), current_user: Usuario = Depends(get_current_user)):
    return VentaEsperaService.create(db, current_user.id, payload.cliente_nombre, payload.payload)


@router.delete("/ventas-espera/{held_id}")
def claim_held_sale(held_id: int, db: Session = Depends(get_db)):
    return VentaEsperaService.claim(db, held_id)
