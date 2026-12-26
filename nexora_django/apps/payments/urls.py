from django.urls import path
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.orders.models import Order
from .models import PaymentTransaction, process_demo_payment


class PaymentTxSerializer(serializers.ModelSerializer):
    order_number = serializers.CharField(source="order.order_number", read_only=True)

    class Meta:
        model = PaymentTransaction
        fields = [
            "id", "order_number", "transaction_ref", "gateway_ref", "method",
            "status", "amount", "currency", "is_demo", "demo_note", "failure_reason", "created_at",
        ]


class SimulateDemoPaymentView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        order_number = request.data.get("order_number", "")
        method = request.data.get("method", "CARD")
        outcome = request.data.get("simulated_outcome", "SUCCESS")
        order = Order.objects.filter(order_number=order_number).first()
        if not order:
            return Response({"detail": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        try:
            tx = process_demo_payment(order, method, outcome)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({
            "banner": "DEMO CHECKOUT — NO REAL MONEY WILL BE CHARGED.",
            "transaction": PaymentTxSerializer(tx).data,
            "order_status": order.status,
        }, status=status.HTTP_201_CREATED)


urlpatterns = [path("demo/simulate/", SimulateDemoPaymentView.as_view(), name="demo-payment-simulate")]
