sap.ui.define([
    "sap/ui/core/mvc/ControllerExtension",
    "sap/base/Log",
    "sap/ui/core/format/NumberFormat",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/model/Sorter",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/core/BusyIndicator",
    "sap/ui/Device",
    "sap/m/OverflowToolbar",
    "sap/m/ToolbarSpacer",
    "sap/m/Button",
    "sap/m/ToggleButton",
    "sap/m/Text",
    "sap/m/Select",
    "sap/m/StepInput",
    "sap/ui/core/Item",
    "sap/m/Table",
    "sap/m/Column",
    "sap/m/ColumnListItem",
    "sap/m/Link",
    "sap/m/Popover",
    "sap/m/VBox",
    "sap/ui/mdc/actiontoolbar/ActionToolbarAction",
    "ymqa13fi/libroventas/ext/util/RowGrouper"
], function (ControllerExtension, Log, NumberFormat, Filter, FilterOperator, Sorter, JSONModel, MessageToast,
    MessageBox, BusyIndicator, Device, OverflowToolbar, ToolbarSpacer, Button, ToggleButton, Text, Select, StepInput, Item,
    Table, Column, ColumnListItem, Link, Popover, VBox, ActionToolbarAction, RowGrouper) {
    "use strict";

    /*
     * Libro de Ventas (Fiori Elements OData V4).
     *
     * Port del Libro de Compras (reporte_columnas_dinamicas,
     * TaxReportEnrichedListExtension, OData V2) con el mismo comportamiento:
     *  - Columnas C11..C19 con el nombre de TablaParametros (Sociedad del
     *    filtro, Tipo de Impuesto A). Las que no tienen parametro no se ven en
     *    ningun lado (tabla, "Opciones de vista", "Adaptar filtros").
     *  - El reporte no se muestra hasta pulsar "Ir" con Sociedad, Ejercicio y
     *    Periodo; si cambia un filtro, se oculta hasta volver a pulsar "Ir".
     *  - Detalle con UNA fila por factura (importes sumados) salvo que el
     *    usuario agregue una columna por indicador de impuesto (RowGrouper).
     *  - Paginador (20/50/100), fila "TOTAL PAGINA", encabezados azules,
     *    importes sin moneda, fechas dd.mm.aaaa, scroll horizontal.
     *  - Vistas "Total por Tipo de Documento" y "Total por Tipo de Impuesto".
     *  - Link en DOCUMENTO CONTABLE con 4 destinos del Launchpad.
     *
     * Como funciona la carga (equivalente al "detalle agrupado" de Compras):
     * la tabla MDC de Fiori Elements arma su consulta (ruta con parametros,
     * filtros y orden) y se la entrega a su delegate (updateBinding). Para
     * esta tabla se intercepta ese paso: se piden TODAS las filas del filtro
     * al modelo OData V4, se agrupan/ordenan en el navegador y la tabla
     * interna se liga a un modelo JSON ("lv") mostrando solo la pagina actual.
     */

    // El Libro de Ventas trabaja SIEMPRE con Output Tax (A)
    var FIXED_TAX_TYPE = "A";

    var DYNAMIC_COLUMN = /^C\d+$/i;

    // Campos de fecha del reporte y su formato visual (dd.mm.aaaa)
    var DATE_FIELDS = ["DocumentDate", "PostingDate"];
    var DATE_PATTERN = "dd.MM.yyyy";

    // Anchos fijos (mismos criterios del Libro de Compras)
    var COLUMN_WIDTHS = {
        nit: "9rem",
        serie: "10.5rem",
        tipdocsat: "5rem"
    };
    var SCROLL_COLUMN_WIDTHS = {
        documentdate: "7rem",
        nodocumento: "9rem",
        nombrecliente: "18rem",
        importeiva: "8rem",
        total: "9rem",
        nocliente: "8.5rem",
        accountingdocument: "9rem"
    };
    var SCROLL_DEFAULT_WIDTH = "9rem";

    // Paginacion: filas por pagina disponibles (la primera es la predeterminada)
    var PAGE_SIZES = [20, 50, 100];

    // Clase CSS del reporte (ver css/style.css): encabezados en azul, etc.
    var REPORT_STYLE_CLASS = "taxReportTable";

    // Modelo JSON con las filas ya agrupadas que muestra la tabla
    var ROWS_MODEL = "lv";
    var HOOK_RETRY_MS = 200;           // reintento del enganche en el Launchpad
    var HOOK_MAX_ATTEMPTS = 150;       // 30 s como maximo

    // Orden de las columnas del reporte (UI.LineItem): sirve para volver a
    // insertar una columna dinamica en su lugar cuando pasa a tener parametro.
    var COLUMN_ORDER = [
        "DocumentDate", "TipDocSat", "Serie", "NoDocumento", "Nit", "NombreCliente",
        "C11", "C12", "C13", "C14", "C15", "C16", "C17", "C18", "C19",
        "ImporteIVA", "Total", "AccountingDocument"
    ];

    // Campos que pueden verse en la tabla o agregarse desde "Opciones de vista"
    // (mismo criterio que ALLOWED_COLUMNS del Libro de Compras). Las C11..C19
    // se rigen por TablaParametros y se tratan aparte.
    var ALLOWED_COLUMNS = [
        // Columnas del reporte
        "DocumentDate", "TipDocSat", "Serie", "NoDocumento", "AccountingDocument",
        "Nit", "NombreCliente", "ImporteIVA", "Total",
        // Campos opcionales que el usuario puede agregar
        "Customer", "PostingDate", "FiscalPeriod", "AccountingDocumentType", "FiscalYear",
        "TaxCode", "TaxCodeName", "DescTipoDocumento", "CompanyCode"
    ];

    // Campos que siempre se piden al servicio (identidad del documento,
    // drilldown y vistas de totales), ademas de las columnas visibles.
    var BASE_SELECT = [
        "CompanyCode", "AccountingDocument", "FiscalYear", "TaxCode", "TaxCodeName",
        "TipDocSat", "DescTipoDocumento", "CompanyCodeCurrency", "ImporteIVA", "Total"
    ];

    // Botones de la toolbar de la tabla que solo aplican al detalle
    var SUMMARY_HIDDEN_BUTTONS = ["-settings", "-export"];

    // Botones estandar de la toolbar que el Libro de Compras no tiene
    var HIDDEN_TOOLBAR_BUTTONS = ["-copy", "-showHideDetails"];

    /* ============================================================ */
    /* Utilidades                                                   */
    /* ============================================================ */

    function isDynamic(sKey) {
        return DYNAMIC_COLUMN.test(String(sKey || ""));
    }

    /** Campos numericos con total de pagina: C11..C99, IVA y TOTAL. */
    function isAmountKey(sKey) {
        return RowGrouper.isAmountField(sKey);
    }

    function trimValue(vValue) {
        return String(vValue === null || vValue === undefined ? "" : vValue).trim();
    }

    function getColumnKey(oColumn) {
        if (oColumn.getPropertyKey) {
            return oColumn.getPropertyKey() || "";
        }
        return oColumn.getDataProperty ? oColumn.getDataProperty() || "" : "";
    }

    function getFirstConditionValue(mConditions, sKey) {
        var aConditions = mConditions && (mConditions[sKey] || mConditions["$Parameter." + sKey]);
        var oCondition = aConditions && aConditions[0];
        var vValue = oCondition && oCondition.values && oCondition.values[0];
        return vValue === undefined || vValue === null ? "" : String(vValue).trim();
    }

    var oAmountFormatter = null;

    function getAmountFormatter() {
        if (!oAmountFormatter) {
            oAmountFormatter = NumberFormat.getFloatInstance({
                minFractionDigits: 2,
                maxFractionDigits: 2,
                groupingEnabled: true
            });
        }
        return oAmountFormatter;
    }

    /** Importe con miles y 2 decimales (sin moneda). */
    function formatAmount(vValue) {
        if (vValue === null || vValue === undefined || vValue === "") {
            return "";
        }
        var fNumber = parseFloat(vValue);
        return isNaN(fNumber) ? String(vValue) : getAmountFormatter().format(fNumber);
    }

    /** Fecha Edm.Date ("2026-10-01") como dd.mm.aaaa. */
    function formatDate(vValue) {
        if (!vValue) {
            return "";
        }
        if (vValue instanceof Date) {
            return ("0" + vValue.getDate()).slice(-2) + "." + ("0" + (vValue.getMonth() + 1)).slice(-2)
                + "." + vValue.getFullYear();
        }
        var aMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(vValue));
        return aMatch ? aMatch[3] + "." + aMatch[2] + "." + aMatch[1] : String(vValue);
    }

    function unique(aValues) {
        return aValues.filter(function (sValue, iIndex) {
            return sValue && aValues.indexOf(sValue) === iIndex;
        });
    }

    /** Ejecuta un paso aislado: si falla lo registra y no detiene los demas. */
    function safeRun(fnStep, sLabel) {
        try {
            fnStep();
        } catch (oError) {
            Log.error("[LibroVentas] Fallo el paso '" + sLabel + "':", String(oError));
        }
    }

    /* ============================================================ */
    /* Drilldown de DOCUMENTO CONTABLE (mismos destinos que Compras) */
    /* ============================================================ */

    var DRILL_FIELD = "AccountingDocument";

    function enc(vValue) {
        return encodeURIComponent(String(vValue === undefined || vValue === null ? "" : vValue));
    }

    function drillParams(oRow) {
        return "AccountingDocument=" + enc(oRow.AccountingDocument)
            + "&CompanyCode=" + enc(oRow.CompanyCode)
            + "&FiscalYear=" + enc(oRow.FiscalYear);
    }

    var DRILL_TARGETS = [
        {
            textKey: "drillAnalyzer",
            hash: function (oRow) {
                return "AccountingDocument-analyzeGLLineItem?" + drillParams(oRow);
            }
        },
        {
            textKey: "drillManage",
            hash: function (oRow) {
                return "AccountingDocument-manageV2&/C_ManageJournalEntryTP(CompanyCode='" + enc(oRow.CompanyCode)
                    + "',FiscalYear='" + enc(oRow.FiscalYear)
                    + "',AccountingDocument='" + enc(oRow.AccountingDocument) + "')/";
            }
        },
        {
            textKey: "drillDisplay",
            hash: function (oRow) {
                return "AccountingDocument-displayDocument?" + drillParams(oRow);
            }
        },
        {
            textKey: "drillGLItems",
            hash: function (oRow) {
                return "GLAccount-displayGLLineItemReportingView?" + drillParams(oRow);
            }
        }
    ];

    /* ============================================================ */
    /* Vistas totalizadas                                           */
    /* ============================================================ */

    var SUMMARY_MODES = {
        docType: {
            buttonKey: "summaryButton",
            tooltipKey: "summaryTooltip",
            labelColumns: [{ headerKey: "summaryType", width: "18rem" }],
            group: function (oRow, oBundle) {
                var sCode = trimValue(oRow.TipDocSat);
                var sDescription = trimValue(oRow.DescTipoDocumento);
                var sLabel = sDescription && sCode ? sDescription + " (" + sCode + ")"
                    : (sDescription || sCode || oBundle.getText("summaryNoType"));
                return { id: sCode, sort: sCode, labels: [sLabel] };
            }
        },
        taxCode: {
            buttonKey: "summaryTaxButton",
            tooltipKey: "summaryTaxTooltip",
            labelColumns: [
                { headerKey: "summaryTaxCode", width: "8rem" },
                { headerKey: "summaryTaxCodeName", width: "18rem" }
            ],
            group: function (oRow, oBundle) {
                var sCode = trimValue(oRow.TaxCode);
                var sName = trimValue(oRow.TaxCodeName);
                return {
                    id: sCode + "|" + sName,
                    sort: sCode,
                    labels: [sCode || oBundle.getText("summaryNoTaxCode"), sName]
                };
            }
        }
    };

    /* ============================================================ */
    /* Servicio del PDF (OData V4 YMQA13FISB006)                    */
    /* ============================================================ */

    var PDF_SERVICE = "/sap/opu/odata4/sap/ymqa13fisb006/srvd/sap/ymqa13fisd006/0001/";
    var PDF_ENTITY_SET = "PdfStream";
    var PDF_ACTION = "com.sap.gateway.srvd.ymqa13fisd006.v0001.generarPdf";
    var PDF_MEDIA_PROPERTY = "PdfData";
    var PDF_DEFAULT_NAME = "libro de ventas.pdf";

    /** Error con el mensaje del servicio (formato de error OData V4). */
    function responseError(oResponse, sContext) {
        return oResponse.json().catch(function () { return {}; }).then(function (oBody) {
            var sMessage = oBody && oBody.error && oBody.error.message;
            throw new Error(sMessage || (sContext + " HTTP " + oResponse.status));
        });
    }

    function fetchCsrfToken() {
        return fetch(PDF_SERVICE, {
            method: "HEAD",
            credentials: "same-origin",
            headers: { "X-CSRF-Token": "Fetch" }
        }).then(function (oResponse) {
            var sToken = oResponse.headers.get("X-CSRF-Token");
            if (!sToken) {
                throw new Error("No se obtuvo el token CSRF (HTTP " + oResponse.status + ")");
            }
            return sToken;
        });
    }

    /** POST de la accion enlazada generarPdf: devuelve el registro PdfStream creado. */
    function callGenerarPdf(sToken, mParams) {
        return fetch(PDF_SERVICE + PDF_ENTITY_SET + "/" + PDF_ACTION, {
            method: "POST",
            credentials: "same-origin",
            headers: {
                "X-CSRF-Token": sToken,
                "Content-Type": "application/json",
                "Accept": "application/json"
            },
            body: JSON.stringify(mParams)
        }).then(function (oResponse) {
            if (!oResponse.ok) {
                return responseError(oResponse, "generarPdf");
            }
            return oResponse.json();
        });
    }

    /** Descarga el binario PdfStream(Guid)/PdfData con el nombre del registro. */
    function downloadPdfStream(oRecord) {
        if (!oRecord || !oRecord.Guid) {
            throw new Error("generarPdf no devolvio la clave (Guid)");
        }
        return fetch(PDF_SERVICE + PDF_ENTITY_SET + "(" + oRecord.Guid + ")/" + PDF_MEDIA_PROPERTY, {
            method: "GET",
            credentials: "same-origin"
        }).then(function (oResponse) {
            if (!oResponse.ok) {
                return responseError(oResponse, PDF_MEDIA_PROPERTY);
            }
            return oResponse.blob();
        }).then(function (oBlob) {
            if (!oBlob.size) {
                throw new Error("El PDF llego vacio");
            }
            var sUrl = URL.createObjectURL(oBlob);
            var oLink = document.createElement("a");
            oLink.href = sUrl;
            oLink.download = oRecord.FileName || PDF_DEFAULT_NAME;
            document.body.appendChild(oLink);
            oLink.click();
            document.body.removeChild(oLink);
            setTimeout(function () { URL.revokeObjectURL(sUrl); }, 1000);
        });
    }

    /* ============================================================ */
    /* Delegate de la tabla: se intercepta la carga de datos        */
    /* ============================================================ */

    /**
     * El delegate de Fiori Elements es un objeto compartido: se envuelve una
     * sola vez y solo cambia el comportamiento de las tablas que tengan el
     * manejador __libroVentasBind (la de este reporte).
     */
    /**
     * El delegate se carga de forma asincrona: en el servidor (red mas lenta)
     * todavia no existe al enganchar la tabla y getControlDelegate() lanza
     * una excepcion. Por eso se espera con awaitControlDelegate().
     */
    function interceptDelegate(oTable) {
        var pDelegate = oTable.awaitControlDelegate
            ? oTable.awaitControlDelegate()
            : Promise.resolve(oTable.getControlDelegate());
        return pDelegate.then(wrapDelegate).catch(function (oError) {
            Log.error("[LibroVentas] No se pudo interceptar el delegate de la tabla", String(oError));
        });
    }

    function wrapDelegate(oDelegate) {
        if (!oDelegate || oDelegate.__libroVentasWrapped) {
            return;
        }
        var fnUpdateBinding = oDelegate.updateBinding;
        oDelegate.updateBinding = function (oMdcTable, oBindingInfo) {
            if (oMdcTable && typeof oMdcTable.__libroVentasBind === "function") {
                return oMdcTable.__libroVentasBind(oBindingInfo);
            }
            return fnUpdateBinding.apply(this, arguments);
        };
        oDelegate.__libroVentasWrapped = true;
    }

    return ControllerExtension.extend("ymqa13fi.libroventas.ext.controller.ListReportExt", {

        override: {
            onInit: function () {
                this._mParametrosCache = {};   // "sociedad|tipo" -> promesa con el mapa
                this._mParametrosMap = {};     // "C11" -> descripcion (vacio = ninguna mapeada)
                this._mRemovedColumns = {};    // "C13" -> columna mdc retirada de la tabla
                this._bHooked = false;
                this._bSearched = false;
                this._oRequest = null;         // ruta, filtros y orden de la consulta de la tabla
                this._aRawRows = [];           // filas del servidor (una por indicador)
                this._aRows = [];              // filas que muestra el detalle (agrupadas)
                this._iPage = 0;
                this._iPageSize = PAGE_SIZES[0];
                this._iToken = 0;              // descarta respuestas antiguas
                this._sSummaryMode = "";
                this._oSummaryButtons = {};
                this._mHiddenButtons = {};
                this._bApplyingColumns = false;
                this._iColumnsTimer = null;
                this._oDrillRow = null;
                this._iHookTimer = null;
                this._retryHook(0);
            },

            onAfterRendering: function () {
                this._hookControls();
                this._retryHook(0);
            },

            onExit: function () {
                clearTimeout(this._iHookTimer);
                if (this._oTable) {
                    delete this._oTable.__libroVentasBind;
                }
                if (this._oDrillPopover) {
                    this._oDrillPopover.destroy();
                }
            }
        },

        _getBundle: function () {
            var oModel = this.base.getView().getModel("i18n");
            return oModel ? oModel.getResourceBundle() : { getText: function (sKey) { return sKey; } };
        },

        /* ============================================================ */
        /* Enganche con la tabla y la barra de filtros                  */
        /* ============================================================ */

        _findControl: function (sType) {
            var aFound = this.base.getView().findAggregatedObjects(true, function (oControl) {
                return oControl.isA && oControl.isA(sType);
            });
            return aFound.length ? aFound[0] : null;
        },

        /**
         * En el Launchpad la tabla y la barra de filtros pueden crearse despues
         * del primer onAfterRendering: se reintenta hasta encontrarlas.
         */
        _retryHook: function (iAttempt) {
            if (this._bHooked || iAttempt >= HOOK_MAX_ATTEMPTS) {
                if (!this._bHooked) {
                    Log.error("[LibroVentas] No se encontraron la tabla o la barra de filtros");
                }
                return;
            }
            clearTimeout(this._iHookTimer);
            this._iHookTimer = setTimeout(function () {
                this._hookControls();
                this._retryHook(iAttempt + 1);
            }.bind(this), HOOK_RETRY_MS);
        },

        _hookControls: function () {
            if (this._bHooked) {
                return;
            }
            var oTable = this._findControl("sap.ui.mdc.Table");
            var oFilterBar = this._findControl("sap.ui.mdc.FilterBar");
            if (!oTable || !oFilterBar) {
                return;
            }
            this._bHooked = true;
            this._oTable = oTable;
            this._oFilterBar = oFilterBar;

            var that = this;
            oTable.__libroVentasBind = function (oBindingInfo) {
                that._onTableBind(oBindingInfo);
            };
            interceptDelegate(oTable);

            this._oRowsModel = new JSONModel({ rows: [] });
            this._oRowsModel.setSizeLimit(1000000);

            safeRun(this._setupLayout.bind(this), "setupLayout");
            safeRun(this._hookFilterBar.bind(this), "hookFilterBar");
            safeRun(this._watchColumnChanges.bind(this), "watchColumnChanges");

            oTable.initialized().then(function () {
                safeRun(that._setupInnerTable.bind(that), "setupInnerTable");
                safeRun(that._setupToolbar.bind(that), "setupToolbar");
                return oTable.awaitPropertyHelper();
            }).then(function (oPropertyHelper) {
                that._patchPropertyHelper(oPropertyHelper);
                // Antes de la primera busqueda no hay mapeo: C11..C19 ocultas
                safeRun(that._applyColumns.bind(that), "applyColumns");
            }).catch(function (oError) {
                Log.error("[LibroVentas] No se pudo preparar la tabla", String(oError));
            });

            if (oFilterBar.awaitPropertyHelper) {
                oFilterBar.awaitPropertyHelper().then(function (oPropertyHelper) {
                    that._patchPropertyHelper(oPropertyHelper, true);
                }).catch(function (oError) {
                    Log.error("[LibroVentas] No se pudo preparar la barra de filtros", String(oError));
                });
            }
        },

        /**
         * Pone la tabla dentro de un contenedor junto con la tabla de totales
         * y el paginador (la tabla MDC no admite controles adicionales). El
         * contenedor queda oculto hasta la primera busqueda.
         */
        _setupLayout: function () {
            var oBundle = this._getBundle();
            var oTableApi = this._oTable.getParent();
            var oPage = oTableApi && oTableApi.getParent();

            this._oSummaryInfoText = new Text({ wrapping: false });
            this._oSummaryTable = new Table({
                visible: false,
                noDataText: oBundle.getText("summaryNoData"),
                infoToolbar: new OverflowToolbar({
                    design: "Info",
                    content: [
                        this._oSummaryInfoText,
                        new ToolbarSpacer(),
                        new Button({
                            text: oBundle.getText("summaryBackButton"),
                            icon: "sap-icon://nav-back",
                            type: "Emphasized",
                            press: this._setSummaryMode.bind(this, "")
                        })
                    ]
                })
            }).addStyleClass("taxReportSummaryTable");

            this._createPager();

            this._oReportBox = new VBox({
                visible: false,
                renderType: "Bare"
            }).addStyleClass(REPORT_STYLE_CLASS);

            if (oPage && oPage.isA && oPage.isA("sap.f.DynamicPage") && oPage.getContent() === oTableApi) {
                this._oReportBox.addItem(oTableApi);
                oPage.setContent(this._oReportBox);
            } else {
                // Respaldo: la tabla queda donde esta y los extras no se ven
                Log.warning("[LibroVentas] No se encontro el contenido de la pagina para el paginador");
                this._oTable.addStyleClass(REPORT_STYLE_CLASS);
            }
            this._oReportBox.addItem(this._oSummaryTable);
            this._oReportBox.addItem(this._oPager.oToolbar);

            this._oTable.setHeader(oBundle.getText("reportTitle"));
        },

        /** Ajustes de la tabla interna (sap.m.Table) de la tabla MDC. */
        _setupInnerTable: function () {
            var oInner = this._getInner();
            if (!oInner) {
                return;
            }
            oInner.addStyleClass("taxReportDetail");
            oInner.setModel(this._oRowsModel, ROWS_MODEL);
            // El paginador corta las filas: sin "Mas"
            if (oInner.getGrowing()) {
                oInner.setGrowing(false);
            }
            if (this._oTable.setEnableColumnResize) {
                this._oTable.setEnableColumnResize(false);
            }
            var that = this;
            oInner.attachUpdateFinished(function () {
                safeRun(that._applyColumnLayout.bind(that), "applyColumnLayout");
                safeRun(that._updatePageTotals.bind(that), "updatePageTotals");
                safeRun(that._updatePager.bind(that), "updatePager");
            });
        },

        _getInner: function () {
            return this._oTable && this._oTable._oTable;
        },

        /**
         * Toolbar de la tabla: botones de totales (como en Compras) y se quitan
         * los botones estandar que el Libro de Compras no tiene.
         */
        _setupToolbar: function () {
            var oBundle = this._getBundle();
            var oTable = this._oTable;
            var sTableId = oTable.getId();
            var that = this;

            HIDDEN_TOOLBAR_BUTTONS.forEach(function (sSuffix) {
                var oButton = sap.ui.getCore().byId(sTableId + sSuffix);
                if (oButton) {
                    oButton.setVisible(false);
                }
            });
            // Acciones agregadas por Fiori Elements (p. ej. "Anadir tarjeta a informacion")
            oTable.getActions().forEach(function (oAction) {
                oAction.setVisible(false);
            });

            Object.keys(SUMMARY_MODES).forEach(function (sMode) {
                var oMode = SUMMARY_MODES[sMode];
                var oButton = new ToggleButton({
                    icon: "sap-icon://table-view",
                    text: oBundle.getText(oMode.buttonKey),
                    tooltip: oBundle.getText(oMode.tooltipKey),
                    type: "Transparent",
                    press: function (oEvent) {
                        that._setSummaryMode(oEvent.getParameter("pressed") ? sMode : "");
                    }
                });
                that._oSummaryButtons[sMode] = oButton;
                oTable.addAction(new ActionToolbarAction({ action: oButton }));
            });

            // "Descargar PDF" a la derecha de los botones de totales (como Compras)
            oTable.addAction(new ActionToolbarAction({
                action: new Button({
                    text: oBundle.getText("pdfBackendButtonText"),
                    type: "Transparent",
                    press: this._onExportPdfBackend.bind(this)
                })
            }));
        },

        /* ============================================================ */
        /* PDF generado en backend: accion RAP generarPdf del servicio  */
        /* OData V4 YMQA13FISB006 (entidad PdfStream). La accion crea   */
        /* el registro y el binario se lee de PdfStream(Guid)/PdfData.  */
        /* ============================================================ */

        /** Periodo del filtro con 3 digitos ("10" -> "010"). */
        _getPeriodForBackend: function () {
            var sPeriod = getFirstConditionValue(this._getConditions(), "FiscalPeriod");
            return sPeriod ? ("000" + sPeriod).slice(-3) : "";
        },

        _onExportPdfBackend: function () {
            var oBundle = this._getBundle();
            var mConditions = this._getConditions();
            var mParams = {
                CompanyCode: this._getCompany(),
                FiscalYear: getFirstConditionValue(mConditions, "P_FiscalYear"),
                FiscalPeriod: this._getPeriodForBackend()
            };
            if (!mParams.CompanyCode || !mParams.FiscalYear || !mParams.FiscalPeriod) {
                MessageToast.show(oBundle.getText("pdfBackendMissingParams"));
                return;
            }
            BusyIndicator.show(0);
            fetchCsrfToken().then(function (sToken) {
                return callGenerarPdf(sToken, mParams);
            }).then(function (oRecord) {
                return downloadPdfStream(oRecord);
            }).catch(function (oError) {
                Log.error("[LibroVentas] Error PDF backend", String(oError));
                MessageBox.error(oBundle.getText("pdfBackendError") + "\n\n" + (oError && oError.message || ""));
            }).finally(function () {
                BusyIndicator.hide();
            });
        },

        /* ============================================================ */
        /* Barra de filtros                                             */
        /* ============================================================ */

        _hookFilterBar: function () {
            var that = this;
            this._oFilterBar.attachSearch(function () {
                if (that._hasRequiredFilters()) {
                    that._showReport();
                }
            });
            // Apenas el usuario cambia un filtro, los resultados se ocultan:
            // para volver a verlos hay que pulsar "Ir".
            this._oFilterBar.attachFiltersChanged(function () {
                if (!that._bSearched && that._hasRequiredFilters()) {
                    return;
                }
                if (that._oReportBox && that._oReportBox.getVisible()) {
                    that._oReportBox.setVisible(false);
                }
            });
            this._applyFilterDateFormat();
        },

        _getConditions: function () {
            return (this._oFilterBar && this._oFilterBar.getConditions()) || {};
        },

        _getCompany: function () {
            return getFirstConditionValue(this._getConditions(), "P_CompanyCode").toUpperCase();
        },

        /** Sociedad, Ejercicio y Periodo contable son obligatorios. */
        _hasRequiredFilters: function () {
            var mConditions = this._getConditions();
            return !!(getFirstConditionValue(mConditions, "P_CompanyCode")
                && getFirstConditionValue(mConditions, "P_FiscalYear")
                && getFirstConditionValue(mConditions, "FiscalPeriod"));
        },

        _showReport: function () {
            this._bSearched = true;
            if (this._oReportBox && !this._oReportBox.getVisible()) {
                this._oReportBox.setVisible(true);
            }
        },

        /** Los filtros de fecha se escriben/muestran como dd.mm.aaaa. */
        _applyFilterDateFormat: function () {
            this._oFilterBar.getFilterItems().forEach(function (oField) {
                var sKey = oField.getPropertyKey ? oField.getPropertyKey() : "";
                if (DATE_FIELDS.indexOf(sKey) !== -1 && oField.setDataTypeFormatOptions) {
                    var mOptions = Object.assign({}, oField.getDataTypeFormatOptions(), { pattern: DATE_PATTERN });
                    oField.setDataTypeFormatOptions(mOptions);
                }
            });
        },

        /**
         * Hace que los dialogos de personalizacion ("Opciones de vista" y
         * "Adaptar filtros") muestren las C11..C19 con el nombre de
         * TablaParametros y oculten las que no tienen parametro. Las
         * propiedades del PropertyHelper estan congeladas: se devuelve una
         * copia (prototipo = propiedad original) con label/visible propios.
         */
        _patchPropertyHelper: function (oPropertyHelper, bFilterBar) {
            if (!oPropertyHelper || oPropertyHelper.__libroVentasPatched) {
                return;
            }
            oPropertyHelper.__libroVentasPatched = true;
            var that = this;
            var mWrapped = {};

            var fnWrap = function (oProperty) {
                if (!oProperty || !oProperty.name) {
                    return oProperty;
                }
                var sName = oProperty.name;
                var bVisible;
                var sLabel = oProperty.label;
                if (isDynamic(sName)) {
                    var sDesc = that._mParametrosMap[sName.toUpperCase()];
                    bVisible = !!sDesc;
                    sLabel = sDesc || sLabel;
                } else if (!bFilterBar && ALLOWED_COLUMNS.indexOf(sName) === -1) {
                    bVisible = false;
                } else {
                    return oProperty;
                }
                var sCacheKey = sName + "|" + sLabel + "|" + bVisible;
                if (!mWrapped[sCacheKey]) {
                    var oCopy = Object.create(oProperty);
                    Object.defineProperty(oCopy, "label", { value: sLabel, enumerable: true });
                    if (bFilterBar) {
                        // "Adaptar filtros" usa hiddenFilter en lugar de visible
                        Object.defineProperty(oCopy, "hiddenFilter", {
                            value: bVisible ? oProperty.hiddenFilter : true, enumerable: true
                        });
                    } else {
                        Object.defineProperty(oCopy, "visible", {
                            value: bVisible && oProperty.visible !== false, enumerable: true
                        });
                    }
                    mWrapped[sCacheKey] = oCopy;
                }
                return mWrapped[sCacheKey];
            };

            var fnGetProperty = oPropertyHelper.getProperty.bind(oPropertyHelper);
            var fnGetProperties = oPropertyHelper.getProperties.bind(oPropertyHelper);
            oPropertyHelper.getProperty = function (sName) {
                return fnWrap(fnGetProperty(sName));
            };
            oPropertyHelper.getProperties = function () {
                return fnGetProperties().map(fnWrap);
            };
        },

        /* ============================================================ */
        /* TablaParametros                                              */
        /* ============================================================ */

        /**
         * Lee /TablaParametros filtrando EN EL SERVIDOR por Sociedad y Tipo de
         * Impuesto. Devuelve el mapa FieldName (mayusculas) -> DescripcionGrup.
         * Se cachea por sociedad|tipo.
         */
        _loadParametros: function (sCompany, sTaxType) {
            var sKey = sCompany + "|" + sTaxType;
            if (this._mParametrosCache[sKey]) {
                return this._mParametrosCache[sKey];
            }
            var oModel = this.base.getView().getModel();
            var aFilters = [new Filter("TaxType", FilterOperator.EQ, sTaxType)];
            if (sCompany) {
                aFilters.push(new Filter("Sociedad", FilterOperator.EQ, sCompany));
            }
            var oListBinding = oModel.bindList("/TablaParametros", undefined, undefined, aFilters, {
                $select: "Sociedad,Taxc,Grup,FieldName,DescripcionGrup,TaxType"
            });
            var that = this;
            this._mParametrosCache[sKey] = oListBinding.requestContexts(0, 500).then(function (aContexts) {
                var mMap = {};
                aContexts.forEach(function (oContext) {
                    var oRow = oContext.getObject() || {};
                    if (trimValue(oRow.TaxType).toUpperCase() !== sTaxType) {
                        return;
                    }
                    if (sCompany && trimValue(oRow.Sociedad).toUpperCase() !== sCompany) {
                        return;
                    }
                    var sField = trimValue(oRow.FieldName).toUpperCase();
                    var sDesc = trimValue(oRow.DescripcionGrup);
                    if (sField && sDesc && !mMap[sField]) {
                        mMap[sField] = sDesc;
                    }
                });
                oListBinding.destroy();
                return mMap;
            }).catch(function (oError) {
                delete that._mParametrosCache[sKey]; // permite reintentar
                oListBinding.destroy();
                throw oError;
            });
            return this._mParametrosCache[sKey];
        },

        /** Columnas C11..C99 mapeadas que existen en el servicio, en orden numerico. */
        _getMappedDynamicKeys: function () {
            var that = this;
            return Object.keys(this._mParametrosMap || {}).filter(function (sKey) {
                return isDynamic(sKey) && that._isEntityField(sKey);
            }).sort(function (a, b) {
                return parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10);
            });
        },

        _isEntityField: function (sField) {
            var oMetaModel = this.base.getView().getModel().getMetaModel();
            return !!oMetaModel.getObject("/TaxReportEnriched/Set/" + sField);
        },

        /* ============================================================ */
        /* Columnas                                                     */
        /* ============================================================ */

        /**
         * Renombra las C11..C19 con parametro y retira de la tabla las que no
         * lo tienen. Las retiradas se guardan para volver a insertarlas en su
         * posicion si otra Sociedad si las tiene configuradas.
         */
        _applyColumns: function () {
            var oTable = this._oTable;
            if (!oTable) {
                return;
            }
            var mMap = this._mParametrosMap;
            var that = this;
            this._bApplyingColumns = true;
            try {
                oTable.getColumns().forEach(function (oColumn) {
                    var sKey = getColumnKey(oColumn).toUpperCase();
                    if (isDynamic(sKey) && !mMap[sKey]) {
                        oTable.removeColumn(oColumn);
                        that._mRemovedColumns[sKey] = oColumn;
                    }
                });
                COLUMN_ORDER.forEach(function (sKey) {
                    var oColumn = that._mRemovedColumns[sKey];
                    if (!oColumn || !mMap[sKey]) {
                        return;
                    }
                    delete that._mRemovedColumns[sKey];
                    oTable.insertColumn(oColumn, that._getInsertIndex(sKey));
                });
                oTable.getColumns().forEach(function (oColumn) {
                    var sKey = getColumnKey(oColumn).toUpperCase();
                    var sDesc = mMap[sKey];
                    if (isDynamic(sKey) && sDesc && oColumn.getHeader() !== sDesc) {
                        oColumn.setHeader(sDesc);
                    }
                });
            } finally {
                this._bApplyingColumns = false;
            }
        },

        _getInsertIndex: function (sKey) {
            var iWanted = COLUMN_ORDER.indexOf(sKey);
            var iIndex = 0;
            this._oTable.getColumns().forEach(function (oColumn, i) {
                var iOrder = COLUMN_ORDER.indexOf(getColumnKey(oColumn));
                if (iOrder !== -1 && iOrder < iWanted) {
                    iIndex = i + 1;
                }
            });
            return iIndex;
        },

        /**
         * Si el usuario agrega, quita o mueve columnas ("Opciones de vista",
         * variantes) la plantilla de filas debe rehacerse y, si cambio el modo
         * de agrupacion, se vuelve a consultar.
         */
        _watchColumnChanges: function () {
            var that = this;
            var oTable = this._oTable;
            ["addColumn", "insertColumn", "removeColumn", "removeAllColumns", "moveColumn"].forEach(function (sMethod) {
                var fnOriginal = oTable[sMethod];
                if (typeof fnOriginal !== "function") {
                    return;
                }
                oTable[sMethod] = function () {
                    var vResult = fnOriginal.apply(this, arguments);
                    if (!that._bApplyingColumns && that._oRequest) {
                        clearTimeout(that._iColumnsTimer);
                        that._iColumnsTimer = setTimeout(function () {
                            safeRun(that._reload.bind(that, true), "reloadAfterColumnChange");
                        }, 300);
                    }
                    return vResult;
                };
            });
        },

        /** Claves de las columnas visibles de la tabla, en su orden. */
        _getVisibleKeys: function () {
            return this._oTable.getColumns().map(getColumnKey).filter(Boolean);
        },

        /**
         * Anchos, sin popin (todas las columnas en horizontal con scroll en
         * escritorio/tableta) y encabezados en varias lineas.
         */
        _applyColumnLayout: function () {
            var oInner = this._getInner();
            if (!oInner) {
                return;
            }
            var bScroll = !Device.system.phone;
            if (bScroll) {
                if (oInner.getAutoPopinMode && oInner.getAutoPopinMode()) {
                    oInner.setAutoPopinMode(false);
                }
                if (oInner.getHiddenInPopin && (oInner.getHiddenInPopin() || []).length) {
                    oInner.setHiddenInPopin([]);
                }
            }
            this._oTable.getColumns().forEach(function (oColumn) {
                var sKey = getColumnKey(oColumn).toLowerCase();
                var sWidth = COLUMN_WIDTHS[sKey]
                    || (bScroll ? (SCROLL_COLUMN_WIDTHS[sKey] || SCROLL_DEFAULT_WIDTH) : "");
                if (sWidth && oColumn.getWidth() !== sWidth) {
                    oColumn.setWidth(sWidth);
                }
            });
            oInner.getColumns().forEach(function (oInnerColumn) {
                if (bScroll && oInnerColumn.getDemandPopin()) {
                    oInnerColumn.setDemandPopin(false);
                }
                // Fiori Elements V4 pone un ancho minimo de pantalla por columna:
                // sin popin la tabla OCULTA las que no caben. Se quita para que
                // todas se vean y aparezca el scroll horizontal.
                if (bScroll && oInnerColumn.getMinScreenWidth && oInnerColumn.getMinScreenWidth()) {
                    oInnerColumn.setMinScreenWidth("");
                }
                var oHeader = oInnerColumn.getHeader && oInnerColumn.getHeader();
                if (oHeader && oHeader.setWrapping && !oHeader.getWrapping()) {
                    oHeader.setWrapping(true);
                }
            });
        },

        /* ============================================================ */
        /* Carga de datos                                               */
        /* ============================================================ */

        /** La tabla MDC pide (re)consultar: Ir, orden, columna nueva, variante. */
        _onTableBind: function (oBindingInfo) {
            if (!this._hasRequiredFilters() || !oBindingInfo || !oBindingInfo.path) {
                // Falta Sociedad, Ejercicio o Periodo: no se consulta ni se muestra
                if (this._oReportBox) {
                    this._oReportBox.setVisible(false);
                }
                return;
            }
            this._showReport();
            var aSorters = oBindingInfo.sorter ? [].concat(oBindingInfo.sorter) : [];
            if (!aSorters.length) {
                // Respaldo del orden de UI.PresentationVariant
                aSorters = [new Sorter("DocumentDate", false), new Sorter("AccountingDocument", false)];
            }
            this._oRequest = {
                path: oBindingInfo.path,
                filters: oBindingInfo.filters ? [].concat(oBindingInfo.filters) : [],
                sorters: aSorters
            };
            this._reload(false);
        },

        /**
         * Lee TablaParametros de la Sociedad, ajusta las columnas, pide TODAS
         * las filas del filtro, las agrupa por factura y muestra la pagina.
         */
        _reload: function (bKeepPage) {
            if (!this._oRequest) {
                return;
            }
            var that = this;
            var oTable = this._oTable;
            var iToken = ++this._iToken;
            var oBundle = this._getBundle();
            oTable.setBusy(true);

            this._loadParametros(this._getCompany(), FIXED_TAX_TYPE).then(function (mMap) {
                if (iToken !== that._iToken) {
                    return null;
                }
                that._mParametrosMap = mMap;
                that._applyColumns();
                if (!that._getMappedDynamicKeys().length) {
                    // Sociedad sin columnas configuradas: tabla vacia con aviso
                    oTable.setNoData(oBundle.getText("noColumnsConfigured"));
                    return [];
                }
                oTable.setNoData(null);
                return that._requestAllRows(that._getSelect());
            }).then(function (aRows) {
                if (iToken !== that._iToken || !aRows) {
                    return;
                }
                that._aRawRows = aRows;
                that._aRows = that._groupRows(aRows);
                if (!bKeepPage) {
                    that._iPage = 0;
                }
                that._bindPage();
                if (that._sSummaryMode) {
                    that._renderSummary();
                }
            }).catch(function (oError) {
                if (iToken !== that._iToken) {
                    return;
                }
                Log.error("[LibroVentas] Error al consultar el reporte", String(oError));
                MessageToast.show(oBundle.getText("loadError"));
                that._aRawRows = [];
                that._aRows = [];
                that._bindPage();
            }).finally(function () {
                if (iToken === that._iToken) {
                    oTable.setBusy(false);
                }
            });
        },

        /** $select: columnas visibles + campos base + C mapeadas (solo campos del servicio). */
        _getSelect: function () {
            var that = this;
            return unique(this._getVisibleKeys().concat(BASE_SELECT, this._getMappedDynamicKeys()))
                .filter(function (sField) {
                    return that._isEntityField(sField);
                });
        },

        _requestAllRows: function (aSelect) {
            var oModel = this.base.getView().getModel();
            var oRequest = this._oRequest;
            var oListBinding = oModel.bindList(oRequest.path, undefined, oRequest.sorters, oRequest.filters, {
                $select: aSelect.join(",")
            });
            return oListBinding.requestContexts(0, Infinity).then(function (aContexts) {
                var aRows = aContexts.map(function (oContext) {
                    return Object.assign({}, oContext.getObject());
                });
                oListBinding.destroy();
                return aRows;
            }, function (oError) {
                oListBinding.destroy();
                throw oError;
            });
        },

        /**
         * Una fila por factura (importes sumados) salvo que se vea una columna
         * por indicador de impuesto; despues se ordena como pidio la tabla.
         */
        _groupRows: function (aRawRows) {
            var aVisible = this._getVisibleKeys();
            var aRows = aRawRows;
            if (RowGrouper.needsGrouping(aVisible)) {
                var aGroupBy = aVisible.concat(["CompanyCode", "AccountingDocument", "FiscalYear"]);
                aRows = RowGrouper.groupRows(aRawRows, this._getSelect(), aGroupBy);
            }
            var aSorters = this._oRequest.sorters.map(function (oSorter) {
                return { path: oSorter.sPath, descending: !!oSorter.bDescending };
            });
            return RowGrouper.sortRows(aRows, aSorters);
        },

        /** Plantilla de fila segun las columnas actuales de la tabla. */
        _createTemplate: function () {
            var that = this;
            var aCells = this._oTable.getColumns().map(function (oColumn) {
                var sKey = getColumnKey(oColumn);
                var sPath = ROWS_MODEL + ">" + sKey;
                if (sKey === DRILL_FIELD) {
                    return new Link({
                        text: "{" + sPath + "}",
                        wrapping: false,
                        press: that._onDocumentLinkPress.bind(that)
                    });
                }
                if (isAmountKey(sKey)) {
                    return new Text({ text: { path: sPath, formatter: formatAmount }, wrapping: false });
                }
                if (DATE_FIELDS.indexOf(sKey) !== -1) {
                    return new Text({ text: { path: sPath, formatter: formatDate }, wrapping: false });
                }
                return new Text({ text: "{" + sPath + "}" });
            });
            return new ColumnListItem({ cells: aCells });
        },

        /** Liga la tabla interna a la pagina actual de las filas agrupadas. */
        _bindPage: function () {
            var oInner = this._getInner();
            if (!oInner) {
                return;
            }
            this._oRowsModel.setData({ rows: this._aRows });
            oInner.bindItems({
                path: ROWS_MODEL + ">/rows",
                template: this._createTemplate(),
                templateShareable: false,
                startIndex: this._iPage * this._iPageSize,
                length: this._iPageSize
            });
            // Contador del titulo: "Libro de Ventas Guatemala (n)"
            if (this._oTable._updateHeaderText) {
                this._oTable._updateHeaderText();
            }
        },

        /* ============================================================ */
        /* Totales de pagina                                            */
        /* ============================================================ */

        _getPageRows: function () {
            var iStart = this._iPage * this._iPageSize;
            return this._aRows.slice(iStart, iStart + this._iPageSize);
        },

        /** Suma de una columna numerica (en milesimas enteras: sin errores de coma flotante). */
        _sumColumn: function (aRows, sKey) {
            var iSum = 0;
            aRows.forEach(function (oRow) {
                var fValue = parseFloat(oRow[sKey]);
                if (!isNaN(fValue)) {
                    iSum += Math.round(fValue * 1000);
                }
            });
            return getAmountFormatter().format(iSum / 1000);
        },

        /**
         * Pie de la tabla con DOS lineas por columna:
         *  1. TOTAL PAGINA: suma de la pagina que se esta viendo.
         *  2. TOTAL GENERAL DEL REPORTE: suma de TODAS las filas del filtro
         *     (this._aRows trae todas las paginas; el paginador solo las corta).
         * Los importes van en sus columnas numericas y las etiquetas en la
         * primera columna no numerica.
         */
        _updatePageTotals: function () {
            var oInner = this._getInner();
            if (!oInner) {
                return;
            }
            var aPageRows = this._getPageRows();
            var aAllRows = this._aRows;
            var aKeys = this._oTable.getColumns().map(getColumnKey);
            var oBundle = this._getBundle();
            var that = this;
            var bLabelPlaced = false;
            oInner.getColumns().forEach(function (oInnerColumn, iIndex) {
                var sKey = aKeys[iIndex];
                var sPage = "";
                var sGrand = "";
                if (aPageRows.length && sKey) {
                    if (isAmountKey(sKey)) {
                        sPage = that._sumColumn(aPageRows, sKey);
                        sGrand = that._sumColumn(aAllRows, sKey);
                    } else if (!bLabelPlaced) {
                        bLabelPlaced = true;
                        sPage = oBundle.getText("pageTotalLabel");
                        sGrand = oBundle.getText("grandTotalLabel");
                    }
                }
                that._setFooter(oInnerColumn, sPage, sGrand, aPageRows.length > 0, !!sKey && !isAmountKey(sKey));
            });
        },

        /**
         * Pone (o actualiza) el pie de una columna: una caja con la linea de la
         * pagina (arriba) y la linea del total general (abajo). Con filas, TODAS
         * las columnas llevan las dos lineas (aunque sin texto) para que el fondo
         * de cada linea cubra la fila completa; sin filas se quita el pie.
         */
        _setFooter: function (oInnerColumn, sPage, sGrand, bHasRows, bLabel) {
            var oFooter = oInnerColumn.getFooter();
            if (!bHasRows) {
                if (oFooter) {
                    oInnerColumn.destroyFooter();
                }
                return;
            }
            if (!oFooter || !oFooter.__lvTotals) {
                var oPageText = new Text({ wrapping: false }).addStyleClass("taxReportPageTotal");
                var oGrandText = new Text({ wrapping: false }).addStyleClass("taxReportGrandTotal");
                oFooter = new VBox({ renderType: "Bare", items: [oPageText, oGrandText] });
                oFooter.__lvTotals = { page: oPageText, grand: oGrandText };
                oInnerColumn.setFooter(oFooter);
            }
            var oTotals = oFooter.__lvTotals;
            // Los textos ya no los alinea la columna (estan dentro de una caja): se alinean como ella
            var sAlign = oInnerColumn.getHAlign();
            [oTotals.page, oTotals.grand].forEach(function (oText) {
                if (oText.getTextAlign() !== sAlign) {
                    oText.setTextAlign(sAlign);
                }
                // Las etiquetas son mas largas que la columna: se dejan desbordar hacia la derecha
                oText.toggleStyleClass("taxReportFooterLabel", bLabel);
            });
            if (oTotals.page.getText() !== sPage) {
                oTotals.page.setText(sPage);
            }
            if (oTotals.grand.getText() !== sGrand) {
                oTotals.grand.setText(sGrand);
            }
        },

        /* ============================================================ */
        /* Paginador                                                    */
        /* ============================================================ */

        _goToPage: function (iPage, iPageSize) {
            if (iPageSize) {
                this._iPageSize = iPageSize;
            }
            var iPages = Math.max(1, Math.ceil(this._aRows.length / this._iPageSize));
            this._iPage = Math.min(Math.max(0, iPage), iPages - 1);
            this._bindPage();
        },

        _createPager: function () {
            var oBundle = this._getBundle();
            var that = this;
            var oPager = { iPages: 1 };

            oPager.oFirst = new Button({
                icon: "sap-icon://media-rewind",
                tooltip: oBundle.getText("pagerFirst"),
                type: "Transparent",
                press: function () { that._goToPage(0); }
            });
            oPager.oPrev = new Button({
                icon: "sap-icon://navigation-left-arrow",
                tooltip: oBundle.getText("pagerPrevious"),
                type: "Transparent",
                press: function () { that._goToPage(that._iPage - 1); }
            });
            oPager.oNext = new Button({
                icon: "sap-icon://navigation-right-arrow",
                tooltip: oBundle.getText("pagerNext"),
                type: "Transparent",
                press: function () { that._goToPage(that._iPage + 1); }
            });
            oPager.oLast = new Button({
                icon: "sap-icon://media-forward",
                tooltip: oBundle.getText("pagerLast"),
                type: "Transparent",
                press: function () { that._goToPage(oPager.iPages - 1); }
            });
            oPager.oPageInput = new StepInput({
                min: 1,
                max: 1,
                value: 1,
                step: 1,
                width: "7rem",
                change: function (oEvent) {
                    var iValue = parseInt(oEvent.getParameter("value"), 10);
                    if (iValue >= 1 && iValue <= oPager.iPages && iValue - 1 !== that._iPage) {
                        that._goToPage(iValue - 1);
                    } else {
                        that._updatePager();
                    }
                }
            });
            oPager.oPageText = new Text({ text: oBundle.getText("pagerPage") });
            oPager.oOfText = new Text({ text: "" });
            oPager.oRange = new Text({ text: "" });
            oPager.oSizeSelect = new Select({
                width: "5.5rem",
                selectedKey: String(this._iPageSize),
                items: PAGE_SIZES.map(function (iSize) {
                    return new Item({ key: String(iSize), text: String(iSize) });
                }),
                change: function (oEvent) {
                    that._goToPage(0, parseInt(oEvent.getParameter("selectedItem").getKey(), 10));
                }
            });
            oPager.oToolbar = new OverflowToolbar({
                visible: false,
                content: [
                    new Text({ text: oBundle.getText("pagerRowsPerPage") }),
                    oPager.oSizeSelect,
                    new ToolbarSpacer(),
                    oPager.oRange,
                    oPager.oFirst,
                    oPager.oPrev,
                    oPager.oPageText,
                    oPager.oPageInput,
                    oPager.oOfText,
                    oPager.oNext,
                    oPager.oLast
                ]
            }).addStyleClass("taxReportPager");
            this._oPager = oPager;
        },

        _updatePager: function () {
            var oPager = this._oPager;
            if (!oPager) {
                return;
            }
            var oBundle = this._getBundle();
            var iTotal = this._aRows.length;
            var iSize = this._iPageSize;
            var iPages = Math.max(1, Math.ceil(iTotal / iSize));
            var iFirst = iTotal ? this._iPage * iSize + 1 : 0;
            var iLast = Math.min(iTotal, (this._iPage + 1) * iSize);
            oPager.iPages = iPages;
            oPager.oPageInput.setMax(iPages);
            oPager.oPageInput.setValue(this._iPage + 1);
            oPager.oOfText.setText(oBundle.getText("pagerOf", [iPages]));
            oPager.oRange.setText(oBundle.getText("pagerRange", [iFirst, iLast, iTotal]));
            oPager.oSizeSelect.setSelectedKey(String(iSize));
            oPager.oFirst.setEnabled(this._iPage > 0);
            oPager.oPrev.setEnabled(this._iPage > 0);
            oPager.oNext.setEnabled(this._iPage < iPages - 1);
            oPager.oLast.setEnabled(this._iPage < iPages - 1);
            oPager.oToolbar.setVisible(iTotal > 0 && !this._sSummaryMode);
        },

        /* ============================================================ */
        /* Vistas totalizadas                                           */
        /* ============================================================ */

        /** Columnas numericas del resumen: C mapeadas, IVA y TOTAL. */
        _getSummaryAmountColumns: function () {
            var that = this;
            var aColumns = this._getMappedDynamicKeys().map(function (sKey) {
                return { header: that._mParametrosMap[sKey], key: sKey };
            });
            aColumns.push({ header: "IVA", key: "ImporteIVA" }, { header: "TOTAL", key: "Total" });
            return aColumns;
        },

        /** Agrupa las filas del servidor segun la vista y suma los importes. */
        _summarize: function (oMode, aAmountColumns) {
            var oBundle = this._getBundle();
            var mGroups = {};
            var aGroups = [];
            var oGrand = { sums: {} };
            aAmountColumns.forEach(function (oCol) { oGrand.sums[oCol.key] = 0; });

            this._aRawRows.forEach(function (oRow) {
                var oInfo = oMode.group(oRow, oBundle);
                var oGroup = mGroups[oInfo.id];
                if (!oGroup) {
                    oGroup = { id: oInfo.id, sort: oInfo.sort, labels: oInfo.labels, docs: {}, sums: {} };
                    aAmountColumns.forEach(function (oCol) { oGroup.sums[oCol.key] = 0; });
                    mGroups[oInfo.id] = oGroup;
                    aGroups.push(oGroup);
                }
                oGroup.docs[[oRow.CompanyCode, oRow.AccountingDocument, oRow.FiscalYear].join("|")] = true;
                aAmountColumns.forEach(function (oCol) {
                    var fValue = parseFloat(oRow[oCol.key]);
                    if (!isNaN(fValue)) {
                        oGroup.sums[oCol.key] += fValue;
                        oGrand.sums[oCol.key] += fValue;
                    }
                });
            });
            aGroups.sort(function (a, b) {
                if (a.sort !== b.sort) {
                    return a.sort < b.sort ? -1 : 1;
                }
                return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
            });
            return { groups: aGroups, grand: oGrand };
        },

        /** Dibuja la tabla resumen: una fila por grupo y TOTAL GENERAL al final. */
        _renderSummary: function () {
            var oMode = SUMMARY_MODES[this._sSummaryMode];
            var oTable = this._oSummaryTable;
            if (!oMode || !oTable) {
                return;
            }
            var oBundle = this._getBundle();
            var aAmountColumns = this._getSummaryAmountColumns();
            var oResult = this._summarize(oMode, aAmountColumns);

            var fnColumn = function (sHeader, bEnd, sWidth) {
                return new Column({ header: new Text({ text: sHeader }), hAlign: bEnd ? "End" : "Begin", width: sWidth });
            };
            var fnItem = function (aTexts, sStyleClass) {
                var oItem = new ColumnListItem({
                    cells: aTexts.map(function (sText) { return new Text({ text: sText }); })
                });
                if (sStyleClass) {
                    oItem.addStyleClass(sStyleClass);
                }
                return oItem;
            };
            var fnAmounts = function (oSums) {
                return aAmountColumns.map(function (oCol) { return formatAmount(oSums[oCol.key]); });
            };

            oTable.destroyItems();
            oTable.destroyColumns();
            oMode.labelColumns.forEach(function (oLabelCol) {
                oTable.addColumn(fnColumn(oBundle.getText(oLabelCol.headerKey), false, oLabelCol.width));
            });
            oTable.addColumn(fnColumn(oBundle.getText("summaryDocuments"), true, "8rem"));
            aAmountColumns.forEach(function (oCol) {
                oTable.addColumn(fnColumn(oCol.header, true, "11rem"));
            });
            oResult.groups.forEach(function (oGroup) {
                oTable.addItem(fnItem(oGroup.labels.concat([String(Object.keys(oGroup.docs).length)], fnAmounts(oGroup.sums))));
            });
            if (oResult.groups.length) {
                var aTotalLabels = oMode.labelColumns.map(function (oLabelCol, iIndex) {
                    return iIndex === 0 ? oBundle.getText("summaryGrandTotal") : "";
                });
                var iTotalDocs = oResult.groups.reduce(function (iSum, oGroup) {
                    return iSum + Object.keys(oGroup.docs).length;
                }, 0);
                oTable.addItem(fnItem(aTotalLabels.concat([String(iTotalDocs)], fnAmounts(oResult.grand.sums)),
                    "taxReportSummaryTotal"));
            }
        },

        /**
         * Activa una vista totalizada ("docType" | "taxCode") o vuelve al
         * detalle (cadena vacia). La toolbar de la tabla se mantiene arriba.
         */
        _setSummaryMode: function (sMode) {
            var oBundle = this._getBundle();
            var oInner = this._getInner();
            if (sMode && !this._oRequest) {
                MessageToast.show(oBundle.getText("pdfNoData"));
                sMode = "";
            }
            this._sSummaryMode = sMode;
            var bOn = !!sMode;
            var that = this;
            Object.keys(this._oSummaryButtons).forEach(function (sKey) {
                that._oSummaryButtons[sKey].setPressed(sKey === sMode);
            });
            if (bOn) {
                this._oSummaryInfoText.setText(oBundle.getText("summaryInfo",
                    [oBundle.getText(SUMMARY_MODES[sMode].buttonKey)]));
                this._renderSummary();
            }
            if (oInner) {
                oInner.toggleStyleClass("taxReportHideRows", bOn);
            }
            this._oSummaryTable.setVisible(bOn);
            this._toggleDetailOnlyButtons(bOn);
            this._updatePager();
        },

        _toggleDetailOnlyButtons: function (bHide) {
            var sTableId = this._oTable.getId();
            var that = this;
            SUMMARY_HIDDEN_BUTTONS.forEach(function (sSuffix) {
                var oButton = sap.ui.getCore().byId(sTableId + sSuffix);
                if (!oButton) {
                    return;
                }
                if (bHide && oButton.getVisible()) {
                    that._mHiddenButtons[sSuffix] = true;
                    oButton.setVisible(false);
                } else if (!bHide && that._mHiddenButtons[sSuffix]) {
                    delete that._mHiddenButtons[sSuffix];
                    oButton.setVisible(true);
                }
            });
        },

        /* ============================================================ */
        /* Drilldown                                                    */
        /* ============================================================ */

        _navigateToHash: function (sShellHash) {
            var oBundle = this._getBundle();
            var oUshell = window.sap && sap.ushell;
            if (!oUshell || !oUshell.Container || !oUshell.Container.getServiceAsync) {
                MessageToast.show(oBundle.getText("drillNoShell"));
                return;
            }
            oUshell.Container.getServiceAsync("CrossApplicationNavigation").then(function (oNavigation) {
                oNavigation.toExternal({ target: { shellHash: sShellHash } });
            }).catch(function (oError) {
                Log.warning("[LibroVentas] Navegacion fallida", sShellHash, String(oError));
                MessageToast.show(oBundle.getText("drillNavError"));
            });
        },

        _getDrillPopover: function () {
            if (!this._oDrillPopover) {
                var oBundle = this._getBundle();
                var that = this;
                var aLinks = DRILL_TARGETS.map(function (oTarget) {
                    return new Link({
                        text: oBundle.getText(oTarget.textKey),
                        press: function () {
                            var oRow = that._oDrillRow;
                            that._oDrillPopover.close();
                            if (oRow) {
                                that._navigateToHash(oTarget.hash(oRow));
                            }
                        }
                    });
                });
                this._oDrillPopover = new Popover({
                    placement: "Auto",
                    contentMinWidth: "16rem",
                    content: [new VBox({ items: aLinks }).addStyleClass("sapUiSmallMargin")]
                });
                this.base.getView().addDependent(this._oDrillPopover);
            }
            return this._oDrillPopover;
        },

        _onDocumentLinkPress: function (oEvent) {
            var oLink = oEvent.getSource();
            var oContext = oLink.getBindingContext(ROWS_MODEL);
            var oRow = oContext && oContext.getObject();
            if (!oRow) {
                return;
            }
            this._oDrillRow = oRow;
            var oPopover = this._getDrillPopover();
            oPopover.setTitle(String(oRow.AccountingDocument || ""));
            oPopover.openBy(oLink);
        }
    });
});
