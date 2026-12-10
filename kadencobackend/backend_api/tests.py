from decimal import Decimal

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from .models import Debtor, DebtorItem, DebtorPayment


class DebtorDebtEntryTests(APITestCase):
    def setUp(self):
        user_model = get_user_model()
        self.client.force_authenticate(user=user_model.objects.create_user(username='debt-test-user'))

    def test_new_client_can_be_created_with_multiple_items(self):
        response = self.client.post('/api/debtors/add/', {
            'name': 'New Client',
            'phone': '0700000001',
            'items': [
                {'description': 'RED G.NUTS', 'quantity': 1, 'unit_price': '100.00'},
                {'description': 'WHITE G.NUTS', 'quantity': 2, 'unit_price': '150.00'},
            ],
        }, format='json')

        self.assertEqual(response.status_code, 200)
        debtor = Debtor.objects.get(name='New Client')
        self.assertEqual(debtor.phone, '0700000001')
        self.assertEqual(debtor.items.count(), 2)
        self.assertEqual(Decimal(response.data['total']), Decimal('400.00'))

    def test_existing_client_can_receive_multiple_items_in_one_request(self):
        debtor = Debtor.objects.create(name='Existing Client', phone='0700000000')

        response = self.client.post('/api/debtors/add/', {
            'debtor_id': debtor.id,
            'items': [
                {'description': 'RED G.NUTS', 'quantity': 2, 'unit_price': '100.00', 'labour': '5.00'},
                {'description': 'WHITE G.NUTS', 'quantity': 1, 'unit_price': '250.00', 'labour': '0'},
            ],
        }, format='json')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(Debtor.objects.count(), 1)
        items = list(DebtorItem.objects.filter(debtor=debtor).order_by('id'))
        self.assertEqual(len(items), 2)
        self.assertEqual([item.total for item in items], [Decimal('205.00'), Decimal('250.00')])
        self.assertEqual(Decimal(response.data['total']), Decimal('455.00'))

    def test_invalid_item_rolls_back_the_whole_debt_entry(self):
        debtor = Debtor.objects.create(name='Existing Client', phone='0700000000')

        response = self.client.post('/api/debtors/add/', {
            'debtor_id': debtor.id,
            'items': [
                {'description': 'RED G.NUTS', 'quantity': 2, 'unit_price': '100.00'},
                {'description': 'Invalid item', 'quantity': 0, 'unit_price': '250.00'},
            ],
        }, format='json')

        self.assertEqual(response.status_code, 400)
        self.assertFalse(DebtorItem.objects.filter(debtor=debtor).exists())

    def test_client_payment_is_allocated_across_oldest_outstanding_items(self):
        debtor = Debtor.objects.create(name='Existing Client', phone='0700000000')
        first_item = DebtorItem.objects.create(
            debtor=debtor, description='RED G.NUTS', quantity=1,
            unit_price=Decimal('100.00'), total=Decimal('100.00')
        )
        second_item = DebtorItem.objects.create(
            debtor=debtor, description='WHITE G.NUTS', quantity=1,
            unit_price=Decimal('200.00'), total=Decimal('200.00')
        )

        response = self.client.post('/api/debtors/record-payment/', {
            'debtor_id': debtor.id,
            'amount': '150.00',
        }, format='json')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            list(DebtorPayment.objects.order_by('item_id').values_list('item_id', 'amount')),
            [(first_item.id, Decimal('100.00')), (second_item.id, Decimal('50.00'))],
        )

    def test_payment_over_the_outstanding_balance_is_rejected(self):
        debtor = Debtor.objects.create(name='Existing Client', phone='0700000000')
        item = DebtorItem.objects.create(
            debtor=debtor, description='RED G.NUTS', quantity=1,
            unit_price=Decimal('100.00'), total=Decimal('100.00')
        )

        response = self.client.post('/api/debtors/record-payment/', {
            'debtor_id': debtor.id,
            'amount': '150.00',
        }, format='json')

        self.assertEqual(response.status_code, 400)
        self.assertFalse(DebtorPayment.objects.filter(item=item).exists())
