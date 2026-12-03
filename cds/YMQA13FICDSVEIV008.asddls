@AccessControl.authorizationCheck: #CHECK
@EndUserText.label: 'Interface View: Libro Ventas GT base pivot'
@Metadata.ignorePropagatedAnnotations: true
@Metadata.allowExtensions: true

// Equivalente de Ventas de YMQAFICDS_TAXRPT_PRINCIPAL (Compras).
// Misma cadena L1 -> L2 -> L3, pero con TaxType = 'A' (IVA repercutido)
// y datos de CLIENTE. Logica de Serie/No.Documento/NIT/Nombre y signo
// tomada de YMQA13FICDSVEIV004 (Libro de Ventas GT ya validado).

define view entity YMQA13FICDSVEIV008
  with parameters
    P_CompanyCode : bukrs,
    P_FiscalYear  : gjahr

  as select from YMQA13FICDSVEIV007( P_CompanyCode: $parameters.P_CompanyCode,
                                    P_FiscalYear:  $parameters.P_FiscalYear ) as L3

  association [0..1] to I_BusinessPartner          as _BusinessPartner on  L3.BusinessPartner = _BusinessPartner.BusinessPartner
  association [0..1] to I_Businesspartnertaxnumber as _BPTaxNumber     on  L3.BusinessPartner = _BPTaxNumber.BusinessPartner

  // Tabla 3 - Tipo de documento SAT (IVA repercutido)
  association [0..1] to ymqa13fitb003              as _TipoDocSat      on  L3.AccountingDocumentType = _TipoDocSat.clase_doc
                                                                       and _TipoDocSat.tax_type      = 'A'

  // Tabla de parametros - indicadores de IVA de ventas
  association [0..1] to YMQAFICDS_TAX_PARAMS       as _TaxParams       on  L3.CompanyCode     = _TaxParams.Sociedad
                                                                       and L3.TaxCode         = _TaxParams.Taxc
                                                                       and _TaxParams.TaxType = 'A'

{
  key L3.CompanyCode,
  key L3.AccountingDocument,
  key L3.FiscalYear,
  key L3.TaxItem,

      L3.TaxCalculationProcedure,
      L3.TaxCode,
      L3.TaxCodeName,

      L3.CompanyCodeCurrency,
      L3.TransactionCurrency,
      L3.DebitCreditCode,

      L3.PostingDate,
      L3.DocumentDate,

      @EndUserText.label: 'Dia'
      concat( concat( concat( concat(
        substring( cast( L3.DocumentDate as abap.char(8) ), 7, 2 ), '.' ),
        substring( cast( L3.DocumentDate as abap.char(8) ), 5, 2 ) ), '.' ),
        substring( cast( L3.DocumentDate as abap.char(8) ), 1, 4 ) )             as DocumentDateFormatted,

      L3.FiscalPeriod,
      L3.AccountingDocumentType,

      @EndUserText.label: 'Tipo de documento'
      _TipoDocSat.tip_doc_sat                                                     as TipDocSat,
      @EndUserText.label: 'Desc. tipo de documento'
      cast( upper( _TipoDocSat.descripcion ) as abap.char(40) )                   as DescTipoDocumento,

      // En Ventas van al reves que en Compras (igual que VEIV004)
      @EndUserText.label: 'Serie'
      cast( upper( L3.DocumentReferenceID ) as abap.char(30) )                    as Serie,
      @EndUserText.label: 'No. documento'
      cast( upper( L3.AccountingDocumentHeaderText ) as abap.char(30) )           as NoDocumento,

      L3.Customer,
      L3.BusinessPartner,

      @EndUserText.label: 'NIT'
      cast( upper(
        case
          when L3.CustomerIsOneTimeAccount = 'X' and L3.CustomerOneTimeTaxID1 <> ''
            then cast( L3.CustomerOneTimeTaxID1 as abap.char(100) )
          when L3.CustomerIsOneTimeAccount = 'X'
            then cast( L3.CustomerOneTimeTaxID2 as abap.char(100) )
          when _BPTaxNumber.BPTaxNumber <> ''
            then cast( _BPTaxNumber.BPTaxNumber as abap.char(100) )
          else cast( _BPTaxNumber.BPTaxLongNumber as abap.char(100) )
        end ) as abap.char(100) )                                                 as Nit,

      @EndUserText.label: 'Cliente'
      cast( upper(
        case
          when L3.CustomerIsOneTimeAccount = 'X'
            then cast( concat_with_space( concat_with_space( concat_with_space(
                   L3.CustomerOneTimeName1, L3.CustomerOneTimeName2, 1 ),
                   L3.CustomerOneTimeName3, 1 ),
                   L3.CustomerOneTimeName4, 1 ) as abap.char(160) )
          else cast( _BusinessPartner.BusinessPartnerFullName as abap.char(160) )
        end ) as abap.char(160) )                                                 as NombreCliente,

      @EndUserText.label: 'No. cliente'
      case
        when L3.BusinessPartner <> '' then L3.BusinessPartner
        else L3.Customer
      end                                                                         as NoCliente,

      // ---------- Montos con signo (H = haber se invierte, igual que VEIV004) ----------
      @EndUserText.label: 'Base imponible'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      case when L3.DebitCreditCode = 'H'
           then cast( 0 as abap.curr(23,2) ) - L3.TaxBaseAmountInCoCodeCrcy
           else L3.TaxBaseAmountInCoCodeCrcy
      end                                                                         as TaxBaseAmountInCoCodeCrcy,

      @EndUserText.label: 'IVA'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      case when L3.DebitCreditCode = 'H'
           then cast( 0 as abap.curr(23,2) ) - L3.TaxAmountInCoCodeCrcy
           else L3.TaxAmountInCoCodeCrcy
      end                                                                         as ImporteIVA,

      @EndUserText.label: 'Total'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      case when L3.DebitCreditCode = 'H'
           then cast( 0 as abap.curr(23,2) ) - ( L3.TaxBaseAmountInCoCodeCrcy + L3.TaxAmountInCoCodeCrcy )
           else L3.TaxBaseAmountInCoCodeCrcy + L3.TaxAmountInCoCodeCrcy
      end                                                                         as Total
}
where
      L3.ReversalReferenceDocument = ''   // no incluir documentos anulados (igual que Compras)
  and _TaxParams.TaxType           = 'A'
