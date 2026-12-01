import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Auth } from '@angular/fire/auth';
import { DataService } from '../../core/data.service';
import { BillingService } from '../../core/billing.service';
import { BILLING_ENABLED, PlanKey as ActivePlanKey } from '../../core/plans';

type PlanKey = Exclude<ActivePlanKey, 'free'>;
const PLANS: { key: PlanKey; name: string; price: string; description: string; featured?: boolean }[] = [
  { key: 'essential', name: 'Essencial', price: 'R$ 9,90/mês', description: '1 sociedade, até 35 membros, 24 atas e 24 convocações por ano.' },
  { key: 'professional', name: 'Profissional', price: 'R$ 29,90/mês', description: 'Até 3 sociedades, 150 membros por sociedade e uso ilimitado.', featured: true },
  { key: 'institutional', name: 'Institucional', price: 'R$ 79,90/mês', description: 'Para organizações que administram várias sociedades.' },
];
@Component({ selector: 'app-billing', standalone: true, imports: [FormsModule], templateUrl: './billing.component.html', styleUrl: './billing.component.css' })
export class BillingComponent {
  readonly data = inject(DataService); private readonly auth = inject(Auth); readonly plans = PLANS;
  readonly billing = inject(BillingService);
  readonly billingEnabled = BILLING_ENABLED;
  constructor(){void this.billing.refreshPlanDates();}
  readonly activePlanName = () => this.billing.plan() === 'free' ? 'Grátis' : PLANS.find(plan => plan.key === this.billing.plan())?.name || 'Grátis';
  readonly planValidityLabel = () => { const end = this.billing.planEndsAt(); if (end === null) return ''; const days = Math.ceil((end - Date.now()) / 86400000); return days <= 0 ? 'Plano expira hoje' : `Plano válido por mais ${days} ${days === 1 ? 'dia' : 'dias'}`; };
  isCurrentPlan(plan: PlanKey): boolean { return this.billing.plan() === plan; }
  readonly busy = signal<PlanKey | ''>(''); readonly error = signal('');
  readonly reconciling = signal(false); subscriptionId = '';
  async subscribe(plan: PlanKey): Promise<void> {
    if (!this.billingEnabled) { this.error.set('A assinatura está temporariamente indisponível.'); return; }
    const society = this.data.selected(), user = this.auth.currentUser; if (!society || !user || this.busy()) return;
    this.busy.set(plan); this.error.set('');
    try {
      const token = await user.getIdToken();
      const response = await fetch('/api/billing/checkout', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ plan, societyId: society.id }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.checkoutUrl) throw new Error(body.error || 'Não foi possível abrir o pagamento.');
      window.location.assign(body.checkoutUrl);
    } catch (error) { this.error.set(error instanceof Error ? error.message : 'Não foi possível iniciar a assinatura.'); }
    finally { this.busy.set(''); }
  }

  async reconcile(): Promise<void> {
    if (!this.billingEnabled) { this.error.set('A verificação de pagamentos está temporariamente indisponível.'); return; }
    const society = this.data.selected(), user = this.auth.currentUser, subscriptionId = this.subscriptionId.trim();
    if (!society || !user || !subscriptionId || this.reconciling()) return;
    this.reconciling.set(true); this.error.set('');
    try {
      const token = await user.getIdToken();
      const response = await fetch('/api/billing/reconcile', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ societyId: society.id, subscriptionId }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.synchronized) throw new Error(body.error || 'Não foi possível confirmar a assinatura.');
      this.error.set('Assinatura confirmada. O plano será atualizado nesta tela.');
      this.subscriptionId = '';
    } catch (error) { this.error.set(error instanceof Error ? error.message : 'Não foi possível verificar a assinatura.'); }
    finally { this.reconciling.set(false); }
  }
}
