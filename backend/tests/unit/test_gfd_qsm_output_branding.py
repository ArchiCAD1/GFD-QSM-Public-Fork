"""The GFD QSM fallback brand in the artifacts a user receives."""

from io import BytesIO
from types import SimpleNamespace

from openpyxl import load_workbook
from pypdf import PdfReader
from reportlab.platypus import Paragraph, SimpleDocTemplate

from app.core import app_branding, company_profile, pdf_appearance
from app.core.email.base import EmailMessage
from app.core.email.service import _attach_company_logo
from app.core.email.templates import COMPANY_LOGO_CID, PRODUCT_LOGO_CID, template_password_reset
from app.core.pdf_branding import branded_doc_metadata, branded_header_footer
from app.core.product_brand import PRODUCT_LOGO_DATA_URL, product_logo_png
from app.modules.bim_hub.exporters.boq_xlsx import build_boq_workbook


def test_reset_email_carries_the_bundled_png_without_a_remote_logo(monkeypatch, tmp_path):
    monkeypatch.setattr(company_profile, "resolve_data_dir", lambda: tmp_path)
    subject, html = template_password_reset("Ann", "https://qsm.example.com/auth/reset?token=fixture")
    assert subject == "Reset your GFD QSM password"
    assert f'src="cid:{PRODUCT_LOGO_CID}"' in html
    assert "OpenConstructionERP" not in html
    assert "openconstructionerp.com" not in html
    message = EmailMessage(to="recipient@example.invalid", subject=subject, html_body=html)
    _attach_company_logo(message)
    _attach_company_logo(message)
    assert [(a.content_id, a.content) for a in message.attachments] == [(PRODUCT_LOGO_CID, product_logo_png())]


def test_tenant_document_logo_stays_instead_of_product_logo(monkeypatch):
    monkeypatch.setattr(
        company_profile,
        "read_company_profile",
        lambda: {"legal_name": "Acme Ltd", "document_logo_png_data_url": PRODUCT_LOGO_DATA_URL},
    )
    subject, html = template_password_reset(None, "https://qsm.example.com/auth/reset?token=fixture")
    assert "Acme Ltd" in html
    assert f'src="cid:{COMPANY_LOGO_CID}"' in html
    assert PRODUCT_LOGO_CID not in html
    message = EmailMessage(to="recipient@example.invalid", subject=subject, html_body=html)
    _attach_company_logo(message)
    assert [a.content_id for a in message.attachments] == [COMPANY_LOGO_CID]


def test_default_pdf_metadata_and_embedded_logo(monkeypatch, tmp_path):
    for module in (app_branding, company_profile, pdf_appearance):
        monkeypatch.setattr(module, "resolve_data_dir", lambda: tmp_path)
    output = BytesIO()
    document = SimpleDocTemplate(output, **branded_doc_metadata())
    document.build([Paragraph("Fixture only")], onFirstPage=branded_header_footer)
    pdf = PdfReader(BytesIO(output.getvalue()))
    assert pdf.metadata.author == "GFD QSM"
    assert "GFD QSM" in pdf.pages[0].extract_text()
    assert len(pdf.pages[0].images) == 1


def test_boq_workbook_properties_use_gfd_qsm():
    output = build_boq_workbook(SimpleNamespace(name="Fixture only"), [])
    wb = load_workbook(BytesIO(output))
    assert wb.properties.creator == wb.properties.lastModifiedBy == "GFD QSM"
