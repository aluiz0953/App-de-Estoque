package com.perfumaria.estoque.service;

import com.perfumaria.estoque.model.Pedido;
import com.perfumaria.estoque.repository.PedidoRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

/** Pure Mockito unit test - no Spring context, no database needed. */
class PedidoServiceTest {

    @InjectMocks private PedidoService pedidoService;
    @Mock private PedidoRepository pedidoRepository;
    @Mock private InventoryService inventoryService;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
    }

    /** What the second of two simultaneous requests sees once it gets the order's lock. */
    @Test
    void pedidoJaConfirmado_naoEConfirmadoNemCanceladoDeNovo() {
        Pedido pedido = new Pedido();
        pedido.setStatus(Pedido.StatusPedido.CONFIRMADO);
        when(pedidoRepository.findByIdForUpdate(7L)).thenReturn(Optional.of(pedido));

        assertThrows(IllegalStateException.class, () -> pedidoService.confirmarPedido(7L, null));
        assertThrows(IllegalStateException.class, () -> pedidoService.cancelarPedido(7L));

        assertEquals(Pedido.StatusPedido.CONFIRMADO, pedido.getStatus());
        verifyNoInteractions(inventoryService);
        verify(pedidoRepository, never()).save(any());
    }
}
