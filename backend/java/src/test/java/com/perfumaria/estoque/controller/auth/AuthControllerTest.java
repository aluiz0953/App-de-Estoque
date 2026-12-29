package com.perfumaria.estoque.controller.auth;

import com.perfumaria.estoque.model.Usuario;
import com.perfumaria.estoque.repository.UsuarioRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Pure Mockito unit test - no Spring context, no database needed. */
class AuthControllerTest {

    @InjectMocks
    private AuthController authController;

    @Mock
    private UsuarioRepository usuarioRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
    }

    @Test
    void register_ignoresTheIdSentByTheClient() throws Exception {
        MockMvcBuilders.standaloneSetup(authController).build()
                .perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"id": 1, "username": "novo", "email": "novo@teste.com", "fullName": "Novo", "passwordHash": "senha-de-teste"}
                        """))
                .andExpect(status().isCreated());

        ArgumentCaptor<Usuario> salvo = ArgumentCaptor.forClass(Usuario.class);
        verify(usuarioRepository).save(salvo.capture());
        // save() updates the existing row when the id is set, so only a null id creates a new account.
        assertNull(salvo.getValue().getId());
        assertEquals("novo", salvo.getValue().getUsername());
    }
}
