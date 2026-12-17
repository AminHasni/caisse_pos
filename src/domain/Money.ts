/**
 * CLASSE IMMUABLE DE GESTION MONÉTAIRE & FISCALE (DINAR TUNISIEN - TND / MILLIMES)
 * --------------------------------------------------------------------------------
 * 1 TND = 1000 Millimes.
 * Toutes les opérations arithmétiques internes s'exécutent en Millimes entiers (BIGINT/Number)
 * afin d'éliminer rigoureusement toute erreur d'arrondi à virgule flottante IEEE-754.
 */

export class Money {
  private readonly millimes: number;

  private constructor(millimes: number) {
    this.millimes = Math.round(millimes);
  }

  public static fromMillimes(millimes: number): Money {
    return new Money(millimes);
  }

  public static fromTnd(tnd: number): Money {
    return new Money(Math.round(Number(tnd || 0) * 1000));
  }

  public static zero(): Money {
    return new Money(0);
  }

  public toMillimes(): number {
    return this.millimes;
  }

  public toTnd(): number {
    return Number((this.millimes / 1000).toFixed(3));
  }

  public add(other: Money): Money {
    return new Money(this.millimes + other.millimes);
  }

  public subtract(other: Money): Money {
    return new Money(this.millimes - other.millimes);
  }

  public multiply(factor: number): Money {
    return new Money(Math.round(this.millimes * factor));
  }

  public isZero(): boolean {
    return this.millimes === 0;
  }

  public isPositive(): boolean {
    return this.millimes > 0;
  }

  public isNegative(): boolean {
    return this.millimes < 0;
  }

  public equals(other: Money): boolean {
    return this.millimes === other.millimes;
  }

  /**
   * Calcul fiscal complet d'une ligne de vente avec arrondi légal au millime
   */
  public static computeLineFiscalAmounts(params: {
    unitPrice: Money;
    quantity: number;
    vatRatePercent: number;
    priceIncludesVat?: boolean;
    discountPercent?: number;
    discountAmount?: Money;
  }): {
    lineGrossHT: Money;
    lineGrossTTC: Money;
    lineNetHT: Money;
    lineNetTTC: Money;
    vatAmount: Money;
    discountTotal: Money;
  } {
    const qty = Math.max(0, Number(params.quantity || 0));
    const vatRate = Math.max(0, Number(params.vatRatePercent || 0)) / 100;
    const priceIncludesVat = params.priceIncludesVat !== false;

    let unitTtcMillimes: number;
    let unitHtMillimes: number;

    if (priceIncludesVat) {
      unitTtcMillimes = params.unitPrice.toMillimes();
      unitHtMillimes = Math.round(unitTtcMillimes / (1 + vatRate));
    } else {
      unitHtMillimes = params.unitPrice.toMillimes();
      unitTtcMillimes = Math.round(unitHtMillimes * (1 + vatRate));
    }

    const lineGrossTtcMillimes = Math.round(unitTtcMillimes * qty);
    const lineGrossHtMillimes = Math.round(unitHtMillimes * qty);

    let discountMillimes = 0;
    if (params.discountPercent && params.discountPercent > 0) {
      discountMillimes = Math.round(lineGrossTtcMillimes * (params.discountPercent / 100));
    } else if (params.discountAmount) {
      discountMillimes = Math.min(lineGrossTtcMillimes, params.discountAmount.toMillimes());
    }

    const lineNetTtcMillimes = Math.max(0, lineGrossTtcMillimes - discountMillimes);
    const lineNetHtMillimes = Math.round(lineNetTtcMillimes / (1 + vatRate));
    const vatMillimes = Math.max(0, lineNetTtcMillimes - lineNetHtMillimes);

    return {
      lineGrossHT: Money.fromMillimes(lineGrossHtMillimes),
      lineGrossTTC: Money.fromMillimes(lineGrossTtcMillimes),
      lineNetHT: Money.fromMillimes(lineNetHtMillimes),
      lineNetTTC: Money.fromMillimes(lineNetTtcMillimes),
      vatAmount: Money.fromMillimes(vatMillimes),
      discountTotal: Money.fromMillimes(discountMillimes),
    };
  }
}
