@AccessControl.authorizationCheck: #CHECK
@EndUserText.label: 'Interface View: Libro Ventas GT flags CPD'
@Metadata.ignorePropagatedAnnotations: true
@Metadata.allowExtensions: true

// Copia de YMQAFICDS_TAXRPT_L3_PRINCIPAL (YATL01) para el Libro de Ventas.
// Flags de cuenta CPD (one-time) y business partner de cliente/proveedor.

define view entity YMQA13FICDSVEIV007
  with parameters
    P_CompanyCode : bukrs,
    P_FiscalYear  : gjahr

  as select from YMQAFICDS_TAXRPT_L2( P_CompanyCode: $parameters.P_CompanyCode, P_FiscalYear: $parameters.P_FiscalYear ) as L2

  association [0..1] to I_Customer as _Customer on  L2.Customer = _Customer.Customer
  association [0..1] to I_Supplier as _Supplier on  L2.Supplier = _Supplier.Supplier

{
  key L2.CompanyCode,
  key L2.AccountingDocument,
  key L2.FiscalYear,
  key L2.TaxItem,

      L2.ReportingCountry,
      L2.TaxCalculationProcedure,
      L2.TaxCode,
      L2.TaxCodeName,

      L2.CompanyCodeCurrency,
      L2.TransactionCurrency,

      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      L2.TaxBaseAmountInCoCodeCrcy,
      @Semantics.amount.currencyCode: 'CompanyCodeCurrency'
      L2.TaxAmountInCoCodeCrcy,
      @Semantics.amount.currencyCode: 'TransactionCurrency'
      L2.TaxBaseAmountInTransCrcy,
      @Semantics.amount.currencyCode: 'TransactionCurrency'
      L2.TaxAmountInTransCrcy,

      L2.TransactionTypeDetermination,
      L2.TaxDataSource,
      L2.DebitCreditCode,

      L2.OriginalReferenceDocument,
      L2.ReferenceDocumentType,
      L2.PostingDate,
      L2.DocumentDate,
      L2.FiscalPeriod,
      L2.AccountingDocumentType,
      L2.DocumentReferenceID,
      L2.AccountingDocumentHeaderText,
      L2.TransactionCode,
      L2.AbsoluteExchangeRate,
      L2.ExchRateIsIndirectQuotation,
      L2.ExchangeRateDate,
      L2.AccountingDocCreatedByUser,
      L2.ReversalReferenceDocument,

      L2.FinancialAccountType,
      L2.Customer,
      _Customer.IsOneTimeAccount               as CustomerIsOneTimeAccount,
      L2.Supplier,
      _Supplier.IsOneTimeAccount               as SupplierIsOneTimeAccount,

      case
        when L2.Customer is not initial
             and ( _Customer.IsOneTimeAccount is null or _Customer.IsOneTimeAccount = ' ' )
          then L2.Customer
        when L2.Supplier is not initial
             and ( _Supplier.IsOneTimeAccount is null or _Supplier.IsOneTimeAccount = ' ' )
          then L2.Supplier
        else cast( '' as bu_partner )
      end                                       as BusinessPartner,

      L2.SupplierOneTimeName1,
      L2.SupplierOneTimeName2,
      L2.SupplierOneTimeName3,
      L2.SupplierOneTimeName4,
      L2.SupplierOneTimeTaxID1,
      L2.SupplierOneTimeTaxID2,
      L2.SupplierOneTimeTaxID3,

      L2.CustomerOneTimeName1,
      L2.CustomerOneTimeName2,
      L2.CustomerOneTimeName3,
      L2.CustomerOneTimeName4,
      L2.CustomerOneTimeTaxID1,
      L2.CustomerOneTimeTaxID2,
      L2.CustomerOneTimeTaxID3

}
