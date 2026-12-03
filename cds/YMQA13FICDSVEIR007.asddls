@AccessControl.authorizationCheck: #NOT_REQUIRED
@EndUserText.label: 'Root View: Libro de Ventas GT pivot'
@Metadata.ignorePropagatedAnnotations: true

// Equivalente de Ventas de YMQAFICDS_TAXRPT_ENRICHED (Compras).
// Pivot: en Ventas las columnas dinamicas son C11..C19 (FIELD_NAME de ymqatb_tax_cfg).

define view entity YMQA13FICDSVEIR007
  with parameters
    P_CompanyCode : bukrs,
    P_FiscalYear  : gjahr

  as select from YMQA13FICDSVEIV008(
      P_CompanyCode: $parameters.P_CompanyCode,
      P_FiscalYear:  $parameters.P_FiscalYear ) as CDS1

  left outer join ymqatb_tax_cfg as CFG11
    on  CDS1.CompanyCode = CFG11.sociedad
    and CDS1.TaxCode     = CFG11.taxco
    and CFG11.field_name = 'C11'

  left outer join ymqatb_tax_cfg as CFG12
    on  CDS1.CompanyCode = CFG12.sociedad
    and CDS1.TaxCode     = CFG12.taxco
    and CFG12.field_name = 'C12'

  left outer join ymqatb_tax_cfg as CFG13
    on  CDS1.CompanyCode = CFG13.sociedad
    and CDS1.TaxCode     = CFG13.taxco
    and CFG13.field_name = 'C13'

  left outer join ymqatb_tax_cfg as CFG14
    on  CDS1.CompanyCode = CFG14.sociedad
    and CDS1.TaxCode     = CFG14.taxco
    and CFG14.field_name = 'C14'

  left outer join ymqatb_tax_cfg as CFG15
    on  CDS1.CompanyCode = CFG15.sociedad
    and CDS1.TaxCode     = CFG15.taxco
    and CFG15.field_name = 'C15'

  left outer join ymqatb_tax_cfg as CFG16
    on  CDS1.CompanyCode = CFG16.sociedad
    and CDS1.TaxCode     = CFG16.taxco
    and CFG16.field_name = 'C16'

  left outer join ymqatb_tax_cfg as CFG17
    on  CDS1.CompanyCode = CFG17.sociedad
    and CDS1.TaxCode     = CFG17.taxco
    and CFG17.field_name = 'C17'

  left outer join ymqatb_tax_cfg as CFG18
    on  CDS1.CompanyCode = CFG18.sociedad
    and CDS1.TaxCode     = CFG18.taxco
    and CFG18.field_name = 'C18'

  left outer join ymqatb_tax_cfg as CFG19
    on  CDS1.CompanyCode = CFG19.sociedad
    and CDS1.TaxCode     = CFG19.taxco
    and CFG19.field_name = 'C19'

{
  key CDS1.CompanyCode,
  key CDS1.AccountingDocument,
  key CDS1.FiscalYear,
  key CDS1.TaxCode,

      CDS1.PostingDate,
      CDS1.FiscalPeriod,
      CDS1.DocumentDate,
      CDS1.DocumentDateFormatted,
      CDS1.AccountingDocumentType,
      CDS1.TipDocSat,
      CDS1.DescTipoDocumento,
      CDS1.Serie,
      CDS1.NoDocumento,
      CDS1.Nit,
      CDS1.NombreCliente,
      CDS1.NoCliente,
      CDS1.Customer,
      CDS1.TaxCodeName,

      CDS1.CompanyCodeCurrency,
      CDS1.TransactionCurrency,

      @EndUserText.label: 'C11'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      sum( case when CFG11.taxco is not null
                then cast( CDS1.TaxBaseAmountInCoCodeCrcy as abap.curr(23,2) )
                else cast( 0                              as abap.curr(23,2) )
           end ) as C11,

      @EndUserText.label: 'C12'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      sum( case when CFG12.taxco is not null
                then cast( CDS1.TaxBaseAmountInCoCodeCrcy as abap.curr(23,2) )
                else cast( 0                              as abap.curr(23,2) )
           end ) as C12,

      @EndUserText.label: 'C13'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      sum( case when CFG13.taxco is not null
                then cast( CDS1.TaxBaseAmountInCoCodeCrcy as abap.curr(23,2) )
                else cast( 0                              as abap.curr(23,2) )
           end ) as C13,

      @EndUserText.label: 'C14'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      sum( case when CFG14.taxco is not null
                then cast( CDS1.TaxBaseAmountInCoCodeCrcy as abap.curr(23,2) )
                else cast( 0                              as abap.curr(23,2) )
           end ) as C14,

      @EndUserText.label: 'C15'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      sum( case when CFG15.taxco is not null
                then cast( CDS1.TaxBaseAmountInCoCodeCrcy as abap.curr(23,2) )
                else cast( 0                              as abap.curr(23,2) )
           end ) as C15,

      @EndUserText.label: 'C16'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      sum( case when CFG16.taxco is not null
                then cast( CDS1.TaxBaseAmountInCoCodeCrcy as abap.curr(23,2) )
                else cast( 0                              as abap.curr(23,2) )
           end ) as C16,

      @EndUserText.label: 'C17'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      sum( case when CFG17.taxco is not null
                then cast( CDS1.TaxBaseAmountInCoCodeCrcy as abap.curr(23,2) )
                else cast( 0                              as abap.curr(23,2) )
           end ) as C17,

      @EndUserText.label: 'C18'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      sum( case when CFG18.taxco is not null
                then cast( CDS1.TaxBaseAmountInCoCodeCrcy as abap.curr(23,2) )
                else cast( 0                              as abap.curr(23,2) )
           end ) as C18,

      @EndUserText.label: 'C19'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      sum( case when CFG19.taxco is not null
                then cast( CDS1.TaxBaseAmountInCoCodeCrcy as abap.curr(23,2) )
                else cast( 0                              as abap.curr(23,2) )
           end ) as C19,

      @EndUserText.label: 'IVA'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      sum( cast( CDS1.ImporteIVA as abap.curr(23,2) ) )  as ImporteIVA,

      @EndUserText.label: 'Total'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      sum( cast( CDS1.Total as abap.curr(23,2) ) )       as Total,

      @EndUserText.label: 'Cantidad'
      count( distinct CDS1.AccountingDocument )          as Cantidad
}
group by
  CDS1.CompanyCode,
  CDS1.AccountingDocument,
  CDS1.FiscalYear,
  CDS1.TaxCode,
  CDS1.PostingDate,
  CDS1.FiscalPeriod,
  CDS1.DocumentDate,
  CDS1.DocumentDateFormatted,
  CDS1.AccountingDocumentType,
  CDS1.TipDocSat,
  CDS1.DescTipoDocumento,
  CDS1.Serie,
  CDS1.NoDocumento,
  CDS1.Nit,
  CDS1.NombreCliente,
  CDS1.NoCliente,
  CDS1.Customer,
  CDS1.TaxCodeName,
  CDS1.CompanyCodeCurrency,
  CDS1.TransactionCurrency
