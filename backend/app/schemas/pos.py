from decimal import Decimal
from typing import List, Optional

from pydantic import BaseModel, Field, field_validator


class VentaItemCreate(BaseModel):
    producto_id: int = Field(gt=0)
    cantidad: int = Field(gt=0, le=100000)
    precio_unitario: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)
    descuento_unitario: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    descuento_porcentaje: Decimal = Field(default=Decimal("0"), ge=0, le=100, max_digits=5, decimal_places=2)


class VentaCreate(BaseModel):
    cliente_id: Optional[int] = Field(default=None, gt=0)
    cliente: Optional[str] = Field(default=None, max_length=255)
    marca_cliente_id: Optional[int] = Field(default=None, gt=0)
    descontar_de_liquidacion: bool = False
    metodo_pago: str = Field(min_length=1, max_length=100)
    items: List[VentaItemCreate] = Field(min_length=1, max_length=100)


class VentaDetalleResponse(BaseModel):
    producto_id: int
    sku: str
    nombre: str
    cantidad: int
    precio_unitario: Decimal
    descuento: Decimal
    subtotal: Decimal


class VentaResponse(BaseModel):
    id: int
    fecha_venta: str
    cliente: str
    metodo_pago: str
    subtotal: Decimal
    subtotal_bruto: Decimal
    descuento_total: Decimal
    comision_pos: Decimal
    total: Decimal
    saldo_pendiente: Decimal | None = None
    items: List[VentaDetalleResponse]


class POSCommissionConfig(BaseModel):
    comision_tarjeta_porcentaje: Decimal = Field(ge=0, le=100, max_digits=5, decimal_places=2)


class DevolucionVentaItemCreate(BaseModel):
    venta_detalle_id: int = Field(gt=0)
    cantidad: int = Field(gt=0, le=100000)


class DevolucionVentaCreate(BaseModel):
    venta_id: int = Field(gt=0)
    motivo: str = Field(min_length=5, max_length=1000)
    lineas: List[DevolucionVentaItemCreate] = Field(min_length=1, max_length=100)


class ReembolsoVentaConfirm(BaseModel):
    referencia: str = Field(min_length=3, max_length=120)


class VentaEsperaCreate(BaseModel):
    cliente_nombre: Optional[str] = Field(default=None, max_length=255)
    payload: dict

    @field_validator("payload")
    @classmethod
    def _validate_cart(cls, payload: dict) -> dict:
        cart = payload.get("cart")
        if not isinstance(cart, list) or not 0 < len(cart) <= 100:
            raise ValueError("La venta en espera debe tener entre 1 y 100 productos")
        return payload
