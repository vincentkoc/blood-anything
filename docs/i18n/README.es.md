# Blood Anything

**Porta tu código a [Blood](https://blood-lang.org/), una función a la vez.**

Blood Anything traduce funciones compatibles de **Python, JavaScript, TypeScript, Ruby, Go y Rust** a archivos `.blood` editables. Compila la versión portada y ejecuta ambas versiones con las mismas entradas. Si difieren, ves la entrada y los dos resultados antes de cambiar una llamada.

[Blood](https://github.com/anomalyco/blood/tree/v0.0.19) es un lenguaje de sistemas en fase prealfa con sintaxis similar a Rust. Comprueba la propiedad de los datos al compilar y genera binarios nativos sin recolector de basura.

![La mascota roja de Blood conecta un cable enorme a un panel de conexiones iluminado.](../assets/signal-check.jpg)

[![Node.js 24+](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![Patrocina a vincentkoc](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Español** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

## ¿Por qué portar código a Blood?

Imagina que quieres distribuir un comando TypeScript a alguien que no tiene Node. El [ejemplo de la tienda](../projects.md) combina funciones portadas de JavaScript y TypeScript con un punto de entrada en Blood. El comando autónomo coincide con el original en los ocho casos de prueba.

Blood también tiene WebAssembly como destino. Esta herramienta solo comprueba compilaciones nativas. Si importa la velocidad, [mide una carga real](../rollout.md#choose-and-record) antes de elegir una función.

## Instala la herramienta y analiza tu proyecto

Con **Node.js 24+** y Git, ejecuta estos comandos en tu proyecto.

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.1
blood-anything plan .
```

npm instala la herramienta desde GitHub. `plan` lee el código sin ejecutarlo ni cambiar archivos. El análisis no necesita compilador, modelo ni cuenta. Busca `automatic` (hay un borrador), `needs_types` (aporta una firma o ejemplos) y `manual` (escribe la versión en Blood).

[Instalación local](../install.md#install-in-a-project) · [Homebrew](../install.md#install-with-homebrew) · [Configuración del agente](../agents.md) · [npx](../install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## De JavaScript a Blood

El envío es gratis para miembros o pedidos de al menos 50 dólares. Los importes usan céntimos enteros. Este es el [código JavaScript](../../examples/pricing.mjs).

```js
export function shipping(subtotal, member) {
  return member || subtotal >= 5000 ? 0 : 795;
}
```

La versión publicada de la herramienta genera esta función Blood. `a0` es el subtotal y `a1` indica si el cliente es miembro.

```blood
pub fn port(a0: i64, a1: bool) -> i64 {
    return (if (a1 || (a0 >= 5000)) { 0 } else { 795 })
}
```

Con [Blood 0.0.19 y Clang 16+](../install.md#install-a-compiler-for-the-node-cli), ejecuta la demostración instalada en un directorio nuevo.

```sh
blood-anything demo shipping
node shipping/check.mjs
```

La demostración prueba primero una [versión incorrecta](../../examples/wrong.blood) con `>` en lugar de `>=`. Sus tres ejemplos iniciales pasan. Para `[5000, false]`, el original devuelve `0`, pero la versión incorrecta devuelve `795`. Un cliente no miembro con un pedido de exactamente 50 dólares pagaría por error 7,95 dólares de envío.

La versión generada coincidió en **las 103 llamadas** y superó **una prueba nativa y dos propiedades muestreadas**. Consulta `shipping/work/port.blood` y los resultados de su comprobación. El cliente exportado imprime `Shipping boundary verified.`

**Ejecuta solo código de confianza.** El perfilado, la grabación y la verificación ejecutan código sin aislamiento. Mantén privados los espacios de trabajo. Una comprobación correcta cubre las entradas muestreadas. No demuestra corrección ni cambia las llamadas.

Para iniciar una segunda conversión, reutiliza el código y los casos de la demostración en un espacio de trabajo nuevo.

```sh
blood-anything convert shipping/pricing.mjs shipping .ports/fees --cases shipping/cases.json
```

Sustituye el archivo fuente, el nombre de la función y los casos por los tuyos. Revisa primero los [límites compatibles](../conversion.md). [Usa tu propia función](../first-port.md#bring-your-own-function) o crea un puente manual si la herramienta no puede generar un borrador.

También puedes escribir la versión en Blood a mano. Nuestra [versión de `html.escape` de Python](../../examples/escape/port.blood) coincidió con **406 llamadas** a la biblioteca estándar. Los casos incluyen Unicode, comillas y volver a escapar `&amp;`. [Ejecuta la comparación](../gate.md#freeze-properties) con Python 3.11+ y las herramientas de compilación nativa.

## ¿Qué función conviene portar primero?

Perfila una ejecución que te importe. Usa un benchmark de Python en `bench.py`.

```sh
blood-anything worth-it . bench.py
```

`worth-it` ejecuta el script y ordena las funciones por el tiempo que consumen ellas y las funciones que llaman. La estimación de mejora supone que ese tiempo se reduce a cero. Si una función ocupa el 2 % de la ejecución, incluso una conversión perfecta ahorra como máximo ese 2 %. [Mide una carga de trabajo](../rollout.md#choose-and-record) antes de reescribirla.

## Próximos pasos

- **Tu propia función** — [Revisa la sintaxis compatible](../conversion.md), [repara una conversión fallida](../first-port.md) o aporta tu implementación Blood.
- **Una aplicación** — [Construye el comando de la tienda](../projects.md) o [compara el comportamiento CLI y HTTP](../apps.md) con fixtures grabadas.
- **Un agente de programación** — [Instala la habilidad del proyecto](../install.md#add-a-skill-to-one-project) o [conecta un cliente MCP de solo lectura](../agents.md).
- **Antes de cambiar las llamadas** — [Pon a prueba un resultado correcto](../verifier.md), luego [compara llamadas reales y prepara la reversión](../rollout.md).

[Todas las guías](../README.md) · [Referencia de comandos](../commands.md) · [Cómo contribuir](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Este proyecto se inspira en [rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything) y la [retrospectiva sobre el verificador de Mojo](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Es independiente y no está afiliado a los autores de Blood.

Publicado bajo la licencia [MIT](../../LICENSE). Consulta el [registro de cambios](../../CHANGELOG.md) y el [procedimiento de publicación](../releasing.md).
