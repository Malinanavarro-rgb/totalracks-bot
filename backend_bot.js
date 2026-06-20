// ===================================
// TOTAL RACKS - BOT WHATSAPP BACKEND
// Node.js + Express + WhatsApp API
// ===================================

const express = require('express');
const axios = require('axios');
const nodemailer = require('nodemailer');
const { PDFDocument, rgb } = require('pdf-lib');
const fs = require('fs');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
app.use(express.json());

// ===== CONFIGURACIÓN =====
const WHATSAPP_API_URL = 'https://api.whatsapp.com/send';
const WHATSAPP_BUSINESS_ACCOUNT_ID = process.env.WHATSAPP_ACCOUNT_ID;
const WHATSAPP_ACCESS_TOKEN = process.env.WHATSAPP_TOKEN;
const WHATSAPP_PHONE = '+528142850036';

// Email Transporter
const emailTransporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

// ===== BASE DE DATOS EN MEMORIA (cambiar por MongoDB en producción) =====
const proyectos = new Map();
const cotizaciones = new Map();

// ===== MODELOS =====
class Proyecto {
    constructor(cliente_id, datos) {
        this.id = Date.now().toString();
        this.cliente_id = cliente_id;
        this.tipo_sistema = datos.tipo_sistema;
        this.ubicacion = datos.ubicacion;
        this.material = datos.material;
        this.medidas = datos.medidas; // { alto, ancho, profundo }
        this.niveles = datos.niveles;
        this.peso_tarima = datos.peso_tarima;
        this.estado = 'pendiente'; // pendiente, validado, cotizacion_enviada, cerrado
        this.fecha_creacion = new Date();
        this.fecha_cita = null;
        this.vendedor = 'Alina Navarro';
    }

    calcularPosiciones() {
        const { alto, ancho, profundo } = this.medidas;
        return Math.floor((alto / 2) * (ancho / 1.2) * (profundo / 1.2) * this.niveles);
    }

    calcularCosto() {
        const posiciones = this.calcularPosiciones();
        const costoPorPosicion = 1560; // MXN con margen incluido
        return posiciones * costoPorPosicion;
    }

    toJSON() {
        return {
            id: this.id,
            cliente_id: this.cliente_id,
            tipo_sistema: this.tipo_sistema,
            ubicacion: this.ubicacion,
            material: this.material,
            medidas: this.medidas,
            niveles: this.niveles,
            peso_tarima: this.peso_tarima,
            posiciones: this.calcularPosiciones(),
            costo_total: this.calcularCosto(),
            estado: this.estado,
            fecha_creacion: this.fecha_creacion,
            fecha_cita: this.fecha_cita,
            vendedor: this.vendedor
        };
    }
}

// ===== ENDPOINTS WHATSAPP WEBHOOK =====

// Verificar webhook de Meta
app.get('/webhook', (req, res) => {
    const verify_token = process.env.WEBHOOK_VERIFY_TOKEN;
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (token === verify_token) {
        res.status(200).send(challenge);
    } else {
        res.status(403).send('Invalid token');
    }
});

// Recibir mensajes de WhatsApp
app.post('/webhook', async (req, res) => {
    try {
        const body = req.body;

        if (body.object) {
            body.entry.forEach(entry => {
                entry.changes.forEach(change => {
                    if (change.value.messages) {
                        change.value.messages.forEach(message => {
                            handleIncomingMessage(
                                message.from,
                                message.text.body,
                                message.timestamp
                            );
                        });
                    }
                });
            });

            res.status(200).send('EVENT_RECEIVED');
        } else {
            res.status(404).send('Not found');
        }
    } catch (error) {
        console.error('Error en webhook:', error);
        res.status(500).send('Error');
    }
});

// ===== MANEJADOR DE MENSAJES ENTRANTES =====
async function handleIncomingMessage(clienteId, mensaje, timestamp) {
    console.log(`📱 Mensaje de ${clienteId}: ${mensaje}`);

    // Detectar intención del usuario
    if (mensaje.toLowerCase().includes('rack') || mensaje.toLowerCase().includes('sistema')) {
        enviarMensajeWhatsApp(clienteId, 
            '¡Hola! 👋 Bienvenido a Total Racks. Somos especialistas en almacenamiento industrial.\n\n' +
            '¿Qué tipo de sistema necesitas?\n' +
            '1️⃣ Rack Selectivo\n' +
            '2️⃣ Rack Dinámico\n' +
            '3️⃣ Lockers\n' +
            '4️⃣ Otro (hablar con vendedor)'
        );
    } 
    else if (mensaje.toLowerCase().includes('configurador')) {
        enviarMensajeWhatsApp(clienteId,
            '🔗 Aquí está nuestro configurador automático:\n\n' +
            'https://totalracks.com.mx/configurador\n\n' +
            'Completa tus datos y el sistema calculará automáticamente:\n' +
            '✓ Posiciones exactas\n' +
            '✓ Costo de tu proyecto\n' +
            '✓ Una propuesta profesional'
        );
    }
    else if (mensaje.toLowerCase().includes('cotizacion') || mensaje.toLowerCase().includes('presupuesto')) {
        enviarMensajeWhatsApp(clienteId,
            '📋 Para generar tu cotización necesito:\n\n' +
            '1️⃣ Medidas del espacio (Alto x Ancho x Profundo)\n' +
            '2️⃣ Tipo de material (Acero / Acero Inoxidable)\n' +
            '3️⃣ Número de niveles\n' +
            '4️⃣ Peso máximo por tarima'
        );
    }
    else {
        enviarMensajeWhatsApp(clienteId,
            '¿En qué puedo ayudarte?\n\n' +
            '📦 Escribe "rack" para hablar de sistemas\n' +
            '🔗 Escribe "configurador" para usar nuestra herramienta\n' +
            '💰 Escribe "cotización" para presupuestos'
        );
    }
}

// ===== ENVIAR MENSAJE WHATSAPP =====
async function enviarMensajeWhatsApp(numeroDestino, mensaje) {
    try {
        const response = await axios.post(
            `https://graph.instagram.com/v18.0/${WHATSAPP_BUSINESS_ACCOUNT_ID}/messages`,
            {
                messaging_product: 'whatsapp',
                to: numeroDestino,
                type: 'text',
                text: { body: mensaje }
            },
            {
                headers: {
                    Authorization: `Bearer ${WHATSAPP_ACCESS_TOKEN}`,
                    'Content-Type': 'application/json'
                }
            }
        );

        console.log(`✓ Mensaje enviado a ${numeroDestino}`);
        return response.data;
    } catch (error) {
        console.error('Error enviando mensaje:', error.response?.data || error.message);
    }
}

// ===== ENDPOINTS API INTERNA =====

// Crear proyecto desde configurador
app.post('/api/proyectos', async (req, res) => {
    try {
        const { cliente_id, cliente_nombre, cliente_email, cliente_telefono, ...datosProyecto } = req.body;

        const proyecto = new Proyecto(cliente_id, datosProyecto);
        proyectos.set(proyecto.id, {
            ...proyecto.toJSON(),
            cliente_nombre,
            cliente_email,
            cliente_telefono
        });

        // Generar cotización PDF
        const pdfPath = await generarPDF(proyecto.toJSON(), cliente_nombre, cliente_email);

        // Enviar a vendedor para validación
        await emailTransporter.sendMail({
            from: process.env.EMAIL_USER,
            to: 'alina.navarro@totalracks.com.mx',
            subject: `📋 Nueva cotización pendiente - ${cliente_nombre}`,
            html: `
                <h2>Nueva Cotización Pendiente</h2>
                <p><strong>Cliente:</strong> ${cliente_nombre}</p>
                <p><strong>Email:</strong> ${cliente_email}</p>
                <p><strong>Sistema:</strong> ${datosProyecto.tipo_sistema}</p>
                <p><strong>Ubicación:</strong> ${datosProyecto.ubicacion}</p>
                <p><strong>Costo Estimado:</strong> $${proyecto.calcularCosto().toLocaleString('es-MX')}</p>
                <p><strong>Posiciones:</strong> ${proyecto.calcularPosiciones()}</p>
                <br>
                <a href="http://localhost:3000/dashboard">Ver en Dashboard</a>
            `,
            attachments: [{
                path: pdfPath
            }]
        });

        // Notificar a cliente que está pendiente
        await enviarMensajeWhatsApp(cliente_telefono,
            '✅ Recibimos tu proyecto!\n\n' +
            'Nuestro equipo está validando:\n' +
            `• ${datosProyecto.tipo_sistema}\n` +
            `• ${proyecto.calcularPosiciones()} posiciones\n` +
            `• Costo estimado: $${proyecto.calcularCosto().toLocaleString('es-MX')}\n\n` +
            'Pronto agendaremos tu cita. ⏳'
        );

        res.json({
            success: true,
            proyecto_id: proyecto.id,
            posiciones: proyecto.calcularPosiciones(),
            costo_total: proyecto.calcularCosto()
        });
    } catch (error) {
        console.error('Error creando proyecto:', error);
        res.status(500).json({ error: error.message });
    }
});

// Obtener proyectos pendientes
app.get('/api/proyectos/pendientes', (req, res) => {
    const pendientes = Array.from(proyectos.values())
        .filter(p => p.estado === 'pendiente');
    
    res.json(pendientes);
});

// Validar y agendar cita
app.post('/api/proyectos/:id/agendar-cita', async (req, res) => {
    try {
        const { id } = req.params;
        const { fecha, hora } = req.body;

        const proyecto = proyectos.get(id);
        if (!proyecto) {
            return res.status(404).json({ error: 'Proyecto no encontrado' });
        }

        proyecto.fecha_cita = `${fecha} ${hora}`;
        proyecto.estado = 'cotizacion_enviada';

        // Enviar cotización y cita al cliente por WhatsApp
        const mensajeCita = `
🎉 ¡Tu proyecto está listo!

📅 Cita confirmada:
${fecha} a las ${hora}
👤 Con: Alina Navarro

Adjunto va tu propuesta técnica y de costos.

¿Preguntas? Estamos aquí para apoyarte. 🙌
        `;

        await enviarMensajeWhatsApp(proyecto.cliente_telefono, mensajeCita);

        res.json({ success: true, proyecto });
    } catch (error) {
        console.error('Error agendando cita:', error);
        res.status(500).json({ error: error.message });
    }
});

// ===== GENERADOR DE PDF =====
async function generarPDF(proyecto, clienteNombre, clienteEmail) {
    // Aquí iría la lógica real de PDF con pdf-lib
    // Por ahora retornamos ruta simulada
    const pdfPath = `./cotizaciones/COT_${proyecto.id}.pdf`;
    
    console.log(`📄 PDF generado: ${pdfPath}`);
    
    // En producción, usar pdf-lib o similar para generar PDF real
    // const pdfDoc = await PDFDocument.create();
    // ... agregar contenido ...
    // await pdfDoc.save();

    return pdfPath;
}

// ===== SERVIR ARCHIVOS ESTÁTICOS =====
app.use(express.static('public'));
app.get('/dashboard', (req, res) => {
    res.sendFile(__dirname + '/dashboard_vendedor.html');
});

app.get('/generador-pdf', (req, res) => {
    res.sendFile(__dirname + '/generador_cotizacion_pdf.html');
});

// ===== INICIAR SERVIDOR =====
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`
    ╔════════════════════════════════════════════╗
    ║   TOTAL RACKS - BOT WHATSAPP BUSINESS      ║
    ║   ✓ Servidor iniciado en puerto ${PORT}        ║
    ║   ✓ Webhook: POST /webhook               ║
    ║   ✓ Dashboard: GET /dashboard             ║
    ║   ✓ Generador PDF: GET /generador-pdf    ║
    ╚════════════════════════════════════════════╝
    `);
});

module.exports = app;
