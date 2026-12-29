package com.perfumaria.estoque.controller;

import com.perfumaria.estoque.model.Cliente;
import com.perfumaria.estoque.model.Linha;
import com.perfumaria.estoque.model.Marca;
import com.perfumaria.estoque.model.Produto;
import com.perfumaria.estoque.repository.ClienteRepository;
import com.perfumaria.estoque.repository.LinhaRepository;
import com.perfumaria.estoque.repository.MarcaRepository;
import com.perfumaria.estoque.repository.ProdutoRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Creating never updates an existing record: save() with an id would overwrite it and, through
 * orphanRemoval, delete its lots/products/lines. Pure Mockito unit test - no database needed.
 */
class CreateIgnoresIdTest {

    @InjectMocks private ProdutoController produtoController;
    @InjectMocks private LinhaController linhaController;
    @InjectMocks private MarcaController marcaController;
    @InjectMocks private ClienteController clienteController;

    @Mock private ProdutoRepository produtoRepository;
    @Mock private LinhaRepository linhaRepository;
    @Mock private MarcaRepository marcaRepository;
    @Mock private ClienteRepository clienteRepository;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
    }

    private static void create(Object controller, String path, String json) throws Exception {
        MockMvcBuilders.standaloneSetup(controller).build()
                .perform(post(path).contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isOk());
    }

    @Test
    void produto() throws Exception {
        create(produtoController, "/api/produtos", "{\"id\": 1, \"nome\": \"Novo\", \"linha\": {\"id\": 5}}");

        ArgumentCaptor<Produto> salvo = ArgumentCaptor.forClass(Produto.class);
        verify(produtoRepository).save(salvo.capture());
        assertNull(salvo.getValue().getId());
        assertEquals(5L, salvo.getValue().getLinha().getId());
    }

    @Test
    void linha() throws Exception {
        Marca marca = new Marca();
        marca.setId(3L);
        when(marcaRepository.findById(3L)).thenReturn(Optional.of(marca));

        create(linhaController, "/api/linhas", "{\"id\": 1, \"nome\": \"Nova\", \"marca\": {\"id\": 3}}");

        ArgumentCaptor<Linha> salva = ArgumentCaptor.forClass(Linha.class);
        verify(linhaRepository).save(salva.capture());
        assertNull(salva.getValue().getId());
        assertEquals(3L, salva.getValue().getMarca().getId());
    }

    @Test
    void marca() throws Exception {
        create(marcaController, "/api/marcas", "{\"id\": 1, \"nome\": \"Nova\"}");

        ArgumentCaptor<Marca> salva = ArgumentCaptor.forClass(Marca.class);
        verify(marcaRepository).save(salva.capture());
        assertNull(salva.getValue().getId());
    }

    @Test
    void cliente() throws Exception {
        create(clienteController, "/api/clientes", "{\"id\": 1, \"nome\": \"Novo\"}");

        ArgumentCaptor<Cliente> salvo = ArgumentCaptor.forClass(Cliente.class);
        verify(clienteRepository).save(salvo.capture());
        assertNull(salvo.getValue().getId());
    }
}
