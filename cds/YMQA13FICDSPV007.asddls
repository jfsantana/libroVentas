@AccessControl.authorizationCheck: #NOT_REQUIRED
@EndUserText.label: 'Projection View: Libro de Ventas GT pivot'
@Metadata.allowExtensions: true

// Capa que se expone en el servicio (YMQA13FISD007).
// Lee el pivot YMQA13FICDSVEIR007 (columnas dinamicas C11..C19).

define view entity YMQA13FICDSPV007
  with parameters
    @Consumption.valueHelpDefinition: [ { entity: { name: 'I_CompanyCode', element: 'CompanyCode' } } ]
    P_CompanyCode : bukrs,
    P_FiscalYear  : gjahr

  as select from YMQA13FICDSVEIR007( P_CompanyCode: $parameters.P_CompanyCode,
                                     P_FiscalYear:  $parameters.P_FiscalYear )

{
      @EndUserText.label: 'Sociedad'
  key CompanyCode,
      @EndUserText.label: 'No. Doc. SAP'
  key AccountingDocument,
      @EndUserText.label: 'Ejercicio'
  key FiscalYear,
      @EndUserText.label: 'Ind.impuestos'
  key TaxCode,

      @EndUserText.label: 'Fe.contab'
      PostingDate,
      @EndUserText.label: 'Per.contable'
      FiscalPeriod,
      @EndUserText.label: 'Fecha documento'
      DocumentDate,
      @EndUserText.label: 'Dia'
      DocumentDateFormatted,
      @EndUserText.label: 'Tp.asiento contable'
      AccountingDocumentType,
      @EndUserText.label: 'Tipo'
      TipDocSat,
      @EndUserText.label: 'Descripcion Tipo documento SAT'
      DescTipoDocumento,
      @EndUserText.label: 'Serie'
      Serie,
      @EndUserText.label: 'No. Documento'
      NoDocumento,
      @EndUserText.label: 'NIT'
      Nit,
      @EndUserText.label: 'Cliente'
      NombreCliente,
      @EndUserText.label: 'No. Cliente'
      NoCliente,
      @EndUserText.label: 'Deudor'
      Customer,
      @EndUserText.label: 'Nombre ind.impuestos'
      TaxCodeName,

      CompanyCodeCurrency,
      TransactionCurrency,

      @EndUserText.label: 'C11'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      C11,
      @EndUserText.label: 'C12'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      C12,
      @EndUserText.label: 'C13'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      C13,
      @EndUserText.label: 'C14'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      C14,
      @EndUserText.label: 'C15'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      C15,
      @EndUserText.label: 'C16'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      C16,
      @EndUserText.label: 'C17'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      C17,
      @EndUserText.label: 'C18'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      C18,
      @EndUserText.label: 'C19'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      C19,

      @EndUserText.label: 'IVA'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      ImporteIVA,
      @EndUserText.label: 'Total'
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      Total,
      @EndUserText.label: 'Cantidad'
      Cantidad
}
